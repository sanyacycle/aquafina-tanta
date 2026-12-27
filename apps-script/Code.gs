/**
 * أكوافينا طنطا — Google Apps Script Web App
 *
 * الغرض: استقبال تسجيل/إغلاق/«أنا جاي لك»/قرار planned وقراءات عداد إنتاج الساعة
 * من تطبيق أكوافينا طنطا وكتابتها في الشيت التجريبي المنفصل أكوافينا طنطا - تجريبي.
 * «المخطط» لا يطلبه المشغل لحظيًا؛ الإنتاج يقرره في نص اليوم أو آخر اليوم.
 *
 * من غير رموز (قرار محمد 2026-12-24): الاسم والدور والخط ييجوا من دخول التطبيق،
 * والسيرفر يتحقق بس إن الدور معروف وإن المشغل على خطه وإن «مخطط» للإنتاج بس.
 * النشر: Execute as: Me، وWho has access: Anyone — أي حد معاه الرابط يقدر يكتب،
 * فدي حماية أضعف من الرموز ومقبولة للتجربة بس.
 */

var CONFIG = {
  SPREADSHEET_ID: '1f1BuA1akR3aAPca-pvJfY3tbHDrrvQySAxHSkxRon1A',
  SHEET_NAME: 'تسجيلات المشغلين',
  PRODUCTION_SHEET_NAME: 'قراءات العداد بالساعة',
  TIME_ZONE: 'Africa/Cairo',
  VERSION: '1.3.0-trial-notoken',
  MAX_TEXT: 1000,
  MAX_NOTES: 4000,
  LIST_DEFAULT_LIMIT: 100,
  LIST_MAX_LIMIT: 300
};

var HEADERS = [
  'رقم التسجيل', 'يوم التشغيل', 'الخط', 'الماكينة', 'العطل / السبب',
  'نوع الوقفة', 'مصدر التخطيط', 'مين قرر التخطيط', 'وقت قرار التخطيط',
  'وقت الوقوف', 'وقت التشغيل', 'المدة بالدقائق', 'سجل بواسطة',
  'دور المسجل', 'صلح بواسطة', 'محتاج', 'رابط الصورة', 'قطع الغيار',
  'SAP', 'Work Order', 'سرعة الفلر/النفخ', 'سبب انخفاض السرعة',
  'نص الصوت الأصلي', 'ملاحظات'
];

var COL = {
  ID: 1, OPERATING_DAY: 2, LINE: 3, MACHINE: 4, FAULT: 5,
  STOP_TYPE: 6, PLANNING_SOURCE: 7, PLANNING_DECIDER: 8,
  PLANNING_DECIDED_AT: 9, STOPPED_AT: 10, RESTARTED_AT: 11,
  DURATION_MINUTES: 12, LOGGED_BY: 13, LOGGER_ROLE: 14,
  FIXED_BY: 15, NEEDED: 16, PHOTO_URL: 17, SPARE_PARTS: 18,
  SAP: 19, WORK_ORDER: 20, SPEED: 21, LOW_SPEED_REASON: 22,
  VOICE_TEXT: 23, NOTES: 24
};

var LINES = ['Line 4', 'Line 5', 'Line 6', 'Line 8'];
var ROLES = [
  'مشغل', 'مهندس إنتاج', 'مهندس صيانة', 'مدير إنتاج', 'مدير صيانة',
  'مدير مصنع', 'مدير P&S', 'فني صيانة كهربية', 'فني صيانة ميكانيكية',
  'مدخل بيانات', 'مراقب سيستم', 'مالك التطبيق'
];
var PLANNED_DECISION_ROLES = ['مهندس إنتاج', 'مدير إنتاج'];
var STOP_TYPES = ['عطل', 'مخطط'];
var PLANNING_SOURCES = ['السكيدول', 'قرار إنتاج'];
var UTILITIES = ['الكهرباء', 'المعالجة', 'الكباسات', 'الأمطار', 'الشيلر', 'التحميل'];

// السرعات الحقيقية/المستهدفة التي تُحسب عليها كفاءة الساعة (لا السرعة المخفضة).
var TRUE_SPEEDS = { 'Line 4': 3000, 'Line 5': 1800, 'Line 6': 800, 'Line 8': 1850 };
var PRODUCTION_UNITS = { 'Line 4': 'كرتونة', 'Line 5': 'كرتونة', 'Line 6': 'زجاجة', 'Line 8': 'كرتونة' };
// إشعار إنتاج الساعة: الإنتاج والمهندسون والإدارة المناسبة. فنيو الكهرباء/الميكانيكا مستبعدون عمدًا.
var PRODUCTION_NOTICE_ROLES = [
  'مشغل', 'مهندس إنتاج', 'مهندس صيانة', 'مدير إنتاج', 'مدير صيانة',
  'مدير مصنع', 'مدير P&S', 'مدخل بيانات', 'مراقب سيستم', 'مالك التطبيق'
];
var PRODUCTION_NOTICE_EXCLUDED_ROLES = ['فني صيانة كهربية', 'فني صيانة ميكانيكية'];
var PRODUCTION_NOTICE_DURATION_MS = 3000;

var PRODUCTION_HEADERS = [
  'رقم التسجيل', 'يوم التشغيل', 'نهاية الساعة', 'وقت التسجيل', 'الخط',
  'قراءة العداد', 'القراءة السابقة', 'إنتاج الساعة', 'المفروض في الفترة',
  'العجز / الزيادة في الفترة', 'الإنتاج التراكمي', 'المفروض التراكمي',
  'العجز / الزيادة التراكمي', 'الكفاءة', 'سبب الانخفاض', 'رابط صورة العداد',
  'سجل بواسطة', 'دور المسجل', 'Reset مؤكد', 'نص الصوت الأصلي', 'ملاحظات'
];
var PCOL = {
  ID: 1, OPERATING_DAY: 2, HOUR_END: 3, RECORDED_AT: 4, LINE: 5,
  COUNTER: 6, PREVIOUS_COUNTER: 7, HOURLY_PRODUCTION: 8, EXPECTED_PERIOD: 9,
  PERIOD_DIFF: 10, CUMULATIVE_PRODUCTION: 11, EXPECTED_CUMULATIVE: 12,
  CUMULATIVE_DIFF: 13, EFFICIENCY: 14, LOW_REASON: 15, PHOTO_URL: 16,
  LOGGED_BY: 17, LOGGER_ROLE: 18, RESET_CONFIRMED: 19, VOICE_TEXT: 20, NOTES: 21
};

/** GET: health بسيط فقط. يدعم JSONP للفحص، ولا يقبل كتابة أو رموزًا في الرابط. */
function doGet(e) {
  var params = (e && e.parameter) || {};
  var action = cleanText_(params.action || 'health', 50);
  if (action !== 'health') {
    return jsonOrJsonp_({ ok: false, error: 'GET supports health only' }, params.callback);
  }
  return jsonOrJsonp_(health_(null, false), params.callback);
}

/**
 * POST: كل العمليات.
 * المتصفح يرسل JSON كنص text/plain لتجنب CORS preflight الذي لا يدعمه Apps Script.
 */
function doPost(e) {
  try {
    var payload = parsePayload_(e);
    var action = cleanText_(payload.action, 50);
    if (!action) return json_({ ok: false, error: 'action is required' });

    if (action === 'health') {
      return json_(health_(actorFromPayload_(payload, true), true));
    }
    var actor = actorFromPayload_(payload, false);
    if (action === 'self_test') {
      requireRole_(actor, ROLES);
      return json_(selfTest_(payload, actor));
    }

    if (actor.role === 'مراقب سيستم' && ['list', 'list_hourly_production', 'production_notice'].indexOf(action) < 0) {
      throw httpError_('monitor role is read-only', 403);
    }

    var result;
    switch (action) {
      case 'register': result = withLock_(function () { return register_(payload, actor); }); break;
      case 'close': result = withLock_(function () { return close_(payload, actor); }); break;
      case 'coming': result = withLock_(function () { return coming_(payload, actor); }); break;
      case 'planned_decision': result = withLock_(function () { return plannedDecision_(payload, actor); }); break;
      case 'set_planned_utilities': result = withLock_(function () { return setPlannedUtilities_(payload, actor); }); break;
      case 'update_details': result = withLock_(function () { return updateDetails_(payload, actor); }); break;
      case 'list': result = list_(payload, actor); break;
      case 'register_hourly_production': result = withLock_(function () { return registerHourlyProduction_(payload, actor); }); break;
      case 'update_counter_reading': result = withLock_(function () { return updateCounterReading_(payload, actor); }); break;
      case 'list_hourly_production': result = listHourlyProduction_(payload, actor); break;
      case 'production_notice': result = productionNotice_(payload, actor); break;
      case 'setup_production_sheet': result = withLock_(function () { return setupProductionSheet_(actor); }); break;
      case 'push_subscribe': result = withLock_(function () { return pushSubscribe_(payload, actor); }); break;
      case 'push_unsubscribe': result = withLock_(function () { return pushUnsubscribe_(payload, actor); }); break;
      default: throw httpError_('unknown action: ' + action, 400);
    }
    if ((action === 'register' || action === 'close') && result && result.ok && !result.duplicate) {
      result.push = sendFaultPush_(action);
    }
    return json_(result);
  } catch (err) {
    return json_({
      ok: false,
      error: String(err && err.message ? err.message : err),
      status: err && err.status ? err.status : 500
    });
  }
}

function parsePayload_(e) {
  if (!e) throw httpError_('empty request', 400);
  var raw = '';
  if (e.postData && e.postData.contents) raw = e.postData.contents;
  else if (e.parameter && e.parameter.payload) raw = e.parameter.payload;
  if (!raw) throw httpError_('JSON body is required', 400);
  if (raw.length > 100000) throw httpError_('request too large', 413);
  try {
    var parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not object');
    return parsed;
  } catch (err) {
    throw httpError_('invalid JSON body', 400);
  }
}

function health_(actor, detailed) {
  var out = {
    ok: true,
    service: 'aquafina-tanta-apps-script',
    version: CONFIG.VERSION,
    serverTime: new Date().toISOString(),
    timeZone: CONFIG.TIME_ZONE,
    authConfigured: false,
    writesRequireToken: false
  };
  if (!detailed) return out;

  // فحص قراءة فقط: لا يكتب ولا ينشئ تبويبات.
  var sheet = getSheet_();
  var headers = sheet.getRange(1, 1, 1, HEADERS.length).getDisplayValues()[0];
  out.sheet = CONFIG.SHEET_NAME;
  out.headersOk = HEADERS.every(function (h, i) { return String(headers[i] || '').trim() === h; });
  out.lastRow = sheet.getLastRow();
  out.actorRole = actor.role;
  out.plannedUtilitiesToday = getPlannedUtilities_();
  var productionSheet = getProductionSheet_(false);
  out.productionSheet = CONFIG.PRODUCTION_SHEET_NAME;
  out.productionSheetExists = !!productionSheet;
  out.productionHeadersOk = productionSheet ? productionHeadersOk_(productionSheet) : false;
  out.productionNoticeDurationMs = PRODUCTION_NOTICE_DURATION_MS;
  out.productionNoticeExcludedRoles = PRODUCTION_NOTICE_EXCLUDED_ROLES;
  out.ok = out.headersOk;
  return out;
}

/** اختبار جاف: يتحقق من شكل الطلب والصلاحية دون أي كتابة في الشيت. */
function selfTest_(payload, actor) {
  var sample = payload.sample || {};
  var checks = [];
  checks.push({ name: 'actor_from_login', ok: true, role: actor.role });
  checks.push({ name: 'planned_decision_permission', ok: canDecidePlanned_(actor) });
  if (sample.action === 'register') {
    validateRegistration_(sample, actor, true);
    checks.push({ name: 'sample_register_valid', ok: true });
  }
  if (sample.action === 'register_hourly_production') {
    var hourly = validateHourlyProduction_(sample, actor);
    checks.push({ name: 'sample_hourly_production_valid', ok: true, line: hourly.line });
  }
  checks.push({ name: 'production_notice_visible', ok: canSeeProductionNotice_(actor), durationMs: PRODUCTION_NOTICE_DURATION_MS });
  var sheet = getSheet_();
  checks.push({ name: 'sheet_headers', ok: health_(actor, true).headersOk, lastRow: sheet.getLastRow() });
  return { ok: checks.every(function (c) { return c.ok || c.name === 'planned_decision_permission'; }), dryRun: true, wrote: false, checks: checks };
}

function register_(payload, actor) {
  var data = validateRegistration_(payload, actor, false);
  var sheet = getSheet_();
  var existingRow = findRowById_(sheet, data.id);
  if (existingRow) {
    return { ok: true, duplicate: true, id: data.id, row: existingRow, message: 'already registered; no second row written' };
  }

  // منع وقفتين مفتوحتين على نفس الخط والماكينة.
  var open = findOpenDuplicate_(sheet, data.line, data.machine);
  if (open && !data.restartedAt) {
    return {
      ok: false, duplicateOpen: true, status: 409,
      error: 'يوجد تسجيل مفتوح بالفعل على نفس الخط والماكينة',
      existingId: open.id, existingRow: open.row
    };
  }

  var row = new Array(HEADERS.length).fill('');
  row[COL.ID - 1] = data.id;
  row[COL.OPERATING_DAY - 1] = data.operatingDay;
  row[COL.LINE - 1] = data.line;
  row[COL.MACHINE - 1] = data.machine;
  row[COL.FAULT - 1] = data.fault;
  row[COL.STOP_TYPE - 1] = data.stopType;
  row[COL.PLANNING_SOURCE - 1] = data.planningSource;
  row[COL.PLANNING_DECIDER - 1] = data.planningDecider;
  row[COL.PLANNING_DECIDED_AT - 1] = data.planningDecidedAt || '';
  row[COL.STOPPED_AT - 1] = data.stoppedAt;
  row[COL.RESTARTED_AT - 1] = data.restartedAt || '';
  // عمود L تملؤه معادلة ARRAYFORMULA الموجودة في L2؛ لا نكتب فوقه.
  row[COL.LOGGED_BY - 1] = actor.name;
  row[COL.LOGGER_ROLE - 1] = actor.role;
  row[COL.FIXED_BY - 1] = data.fixedBy;
  row[COL.NEEDED - 1] = data.needed;
  row[COL.PHOTO_URL - 1] = data.photoUrl;
  row[COL.SPARE_PARTS - 1] = data.spareParts;
  row[COL.SAP - 1] = data.sap;
  row[COL.WORK_ORDER - 1] = data.workOrder;
  row[COL.SPEED - 1] = data.speed;
  row[COL.LOW_SPEED_REASON - 1] = data.lowSpeedReason;
  row[COL.VOICE_TEXT - 1] = data.voiceText;
  row[COL.NOTES - 1] = appendNote_(data.notes, 'event:' + data.clientEventId + ' register by ' + actor.name);

  sheet.appendRow(row.map(sanitizeCell_));
  var writtenRow = sheet.getLastRow();
  return { ok: true, duplicate: false, id: data.id, row: writtenRow, operatingDay: data.operatingDay };
}

function validateRegistration_(payload, actor, dryRun) {
  var id = cleanId_(payload.id || payload.registrationId || payload.clientEventId);
  var clientEventId = cleanId_(payload.clientEventId || id);
  var line = cleanText_(payload.line, 20);
  var machine = cleanText_(payload.machine, 120);
  var fault = cleanText_(payload.fault || payload.reason, CONFIG.MAX_TEXT);
  if (LINES.indexOf(line) < 0) throw httpError_('line must be Line 4, Line 5, Line 6, or Line 8', 400);
  if (!machine) throw httpError_('machine is required', 400);
  if (!fault) fault = 'مش عارف العطل لسه';
  enforceActorLine_(actor, line);

  var now = new Date();
  var stoppedAt = parseDate_(payload.stoppedAt || payload.startedAt) || now;
  var restartedAt = parseDate_(payload.restartedAt || payload.endedAt);
  var manualMinutes = toNumberOrNull_(payload.manualMinutes);
  if (manualMinutes !== null) {
    if (manualMinutes < 0 || manualMinutes > 10080) throw httpError_('manualMinutes out of range', 400);
    if (!restartedAt) restartedAt = new Date(stoppedAt.getTime() + manualMinutes * 60000);
  }
  if (restartedAt && restartedAt.getTime() < stoppedAt.getTime()) {
    throw httpError_('restartedAt is before stoppedAt', 400);
  }

  var stopType = cleanText_(payload.stopType || 'عطل', 20);
  if (STOP_TYPES.indexOf(stopType) < 0) throw httpError_('stopType must be عطل or مخطط', 400);
  var planningSource = '';
  var planningDecider = '';
  var planningDecidedAt = null;
  if (stopType === 'مخطط') {
    // محمد: «المخطط نقوله احنا كإنتاج في نص اليوم أو آخر اليوم».
    // المشغل يسجل الوقفة فقط؛ لا يُطلب منه تصنيفها مخطط لحظيًا، ولا يقبله السيرفر منه.
    if (!canDecidePlanned_(actor)) {
      throw httpError_('planned is decided later by production only: مهندس إنتاج or مدير إنتاج', 403);
    }
    planningSource = cleanText_(payload.planningSource, 30);
    if (PLANNING_SOURCES.indexOf(planningSource) < 0) {
      throw httpError_('planningSource is required for مخطط', 400);
    }
    if (planningSource === 'قرار إنتاج') {
      if (!canDecidePlanned_(actor)) {
        throw httpError_('planned by production decision is allowed only for مهندس إنتاج or مدير إنتاج', 403);
      }
      planningDecider = actor.name;
      planningDecidedAt = now;
    } else {
      // «السكيدول» لا تُقبل من ادعاء المتصفح وحده: لازم تكون المرفقة مفعّلة
      // لليوم بقرار إنتاج سابق (set_planned_utilities) أو تُراجع يدويًا.
      var utility = cleanText_(payload.utility || machine, 80);
      if (!dryRun && getPlannedUtilities_().indexOf(utility) < 0) {
        throw httpError_('utility is not in today planned utilities: ' + utility, 403);
      }
      planningDecider = 'السكيدول';
      planningDecidedAt = now;
    }
  }

  return {
    id: id,
    clientEventId: clientEventId,
    operatingDay: operatingDay_(stoppedAt),
    line: line,
    machine: machine,
    fault: fault,
    stopType: stopType,
    planningSource: planningSource,
    planningDecider: planningDecider,
    planningDecidedAt: planningDecidedAt,
    stoppedAt: stoppedAt,
    restartedAt: restartedAt,
    fixedBy: cleanText_(payload.fixedBy, 120),
    needed: cleanText_(payload.needed, 120),
    photoUrl: cleanUrl_(payload.photoUrl),
    spareParts: cleanText_(payload.spareParts, 500),
    sap: cleanText_(payload.sap, 80),
    workOrder: cleanText_(payload.workOrder, 80),
    speed: cleanText_(payload.speed, 80),
    lowSpeedReason: cleanText_(payload.lowSpeedReason, 500),
    voiceText: cleanText_(payload.voiceText, CONFIG.MAX_TEXT),
    notes: cleanText_(payload.notes, CONFIG.MAX_NOTES) +
      (manualMinutes !== null ? ' [مدة يدوية: ' + manualMinutes + ' دقيقة]' : '')
  };
}

function close_(payload, actor) {
  var id = cleanId_(payload.id || payload.registrationId);
  var clientEventId = cleanId_(payload.clientEventId || id + '-close');
  var sheet = getSheet_();
  var row = findRowById_(sheet, id);
  if (!row) throw httpError_('registration not found: ' + id, 404);
  var values = sheet.getRange(row, 1, 1, HEADERS.length).getValues()[0];
  enforceActorLine_(actor, String(values[COL.LINE - 1] || ''));

  if (values[COL.RESTARTED_AT - 1]) {
    return { ok: true, duplicate: true, alreadyClosed: true, id: id, row: row };
  }
  var stoppedAt = parseDate_(values[COL.STOPPED_AT - 1]) || new Date();
  var restartedAt = parseDate_(payload.restartedAt || payload.endedAt) || new Date();
  var manualMinutes = toNumberOrNull_(payload.manualMinutes);
  if (manualMinutes !== null) {
    if (manualMinutes < 0 || manualMinutes > 10080) throw httpError_('manualMinutes out of range', 400);
    restartedAt = new Date(stoppedAt.getTime() + manualMinutes * 60000);
  }
  if (restartedAt.getTime() < stoppedAt.getTime()) throw httpError_('restartedAt is before stoppedAt', 400);

  sheet.getRange(row, COL.RESTARTED_AT).setValue(restartedAt);
  var fixedBy = cleanText_(payload.fixedBy, 120);
  if (fixedBy) sheet.getRange(row, COL.FIXED_BY).setValue(sanitizeCell_(fixedBy));
  var fault = cleanText_(payload.fault || payload.reason, CONFIG.MAX_TEXT);
  if (fault) sheet.getRange(row, COL.FAULT).setValue(sanitizeCell_(fault));
  applyOptionalDetails_(sheet, row, payload);
  appendRowNote_(sheet, row, 'event:' + clientEventId + ' close by ' + actor.name +
    (manualMinutes !== null ? ' manualMinutes=' + manualMinutes : ''));
  return { ok: true, duplicate: false, id: id, row: row, restartedAt: restartedAt.toISOString() };
}

function coming_(payload, actor) {
  var id = cleanId_(payload.id || payload.registrationId);
  var clientEventId = cleanId_(payload.clientEventId || id + '-coming-' + actor.name);
  var sheet = getSheet_();
  var row = findRowById_(sheet, id);
  if (!row) throw httpError_('registration not found: ' + id, 404);
  var values = sheet.getRange(row, 1, 1, HEADERS.length).getValues()[0];
  if (values[COL.RESTARTED_AT - 1]) return { ok: true, alreadyClosed: true, id: id, row: row };

  // لا يوجد عمود مخصص لـ«جاي لك» في الشيت الحالي، فنحفظها علامة منظمة في الملاحظات
  // وتقرأها list_ لعرض آخر شخص جاي. الاسم من دخول التطبيق.
  var marker = '[coming:' + actor.name + '@' + new Date().toISOString() + ']';
  var notes = String(values[COL.NOTES - 1] || '');
  if (notes.indexOf('event:' + clientEventId) >= 0) {
    return { ok: true, duplicate: true, id: id, row: row, comingBy: actor.name };
  }
  appendRowNote_(sheet, row, marker + ' event:' + clientEventId);
  return { ok: true, duplicate: false, id: id, row: row, comingBy: actor.name };
}

function plannedDecision_(payload, actor) {
  if (!canDecidePlanned_(actor)) {
    throw httpError_('planned decision is allowed only for مهندس إنتاج or مدير إنتاج', 403);
  }
  var id = cleanId_(payload.id || payload.registrationId);
  var clientEventId = cleanId_(payload.clientEventId || id + '-planned');
  var planned = payload.planned !== false;
  var sheet = getSheet_();
  var row = findRowById_(sheet, id);
  if (!row) throw httpError_('registration not found: ' + id, 404);
  var values = sheet.getRange(row, 1, 1, HEADERS.length).getValues()[0];
  var notes = String(values[COL.NOTES - 1] || '');
  if (notes.indexOf('event:' + clientEventId) >= 0) {
    return { ok: true, duplicate: true, id: id, row: row, planned: planned };
  }
  if (planned) {
    sheet.getRange(row, COL.STOP_TYPE).setValue('مخطط');
    sheet.getRange(row, COL.PLANNING_SOURCE).setValue('قرار إنتاج');
    sheet.getRange(row, COL.PLANNING_DECIDER).setValue(sanitizeCell_(actor.name));
    sheet.getRange(row, COL.PLANNING_DECIDED_AT).setValue(new Date());
  } else {
    sheet.getRange(row, COL.STOP_TYPE).setValue('عطل');
    sheet.getRange(row, COL.PLANNING_SOURCE, 1, 3).clearContent();
  }
  appendRowNote_(sheet, row, 'event:' + clientEventId + ' planned=' + planned + ' by ' + actor.name);
  return { ok: true, duplicate: false, id: id, row: row, planned: planned, decidedBy: actor.name };
}

/** إنتاج فقط: تفعيل مرافق مخططة لليوم حتى يقبل السيرفر planned من السكيدول. */
function setPlannedUtilities_(payload, actor) {
  if (!canDecidePlanned_(actor)) {
    throw httpError_('planned utilities can be set only by مهندس إنتاج or مدير إنتاج', 403);
  }
  var utilities = Array.isArray(payload.utilities) ? payload.utilities : [];
  utilities = utilities.map(function (u) { return cleanText_(u, 80); })
    .filter(function (u) { return UTILITIES.indexOf(u) >= 0; });
  var record = {
    operatingDay: operatingDay_(new Date()),
    utilities: utilities,
    decidedBy: actor.name,
    decidedAt: new Date().toISOString()
  };
  PropertiesService.getScriptProperties().setProperty('PLANNED_UTILITIES_JSON', JSON.stringify(record));
  return { ok: true, plannedUtilities: record };
}

function getPlannedUtilities_() {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty('PLANNED_UTILITIES_JSON');
    if (!raw) return [];
    var record = JSON.parse(raw);
    if (record.operatingDay !== operatingDay_(new Date())) return [];
    return Array.isArray(record.utilities) ? record.utilities : [];
  } catch (err) {
    return [];
  }
}

function updateDetails_(payload, actor) {
  var id = cleanId_(payload.id || payload.registrationId);
  var sheet = getSheet_();
  var row = findRowById_(sheet, id);
  if (!row) throw httpError_('registration not found: ' + id, 404);
  var values = sheet.getRange(row, 1, 1, HEADERS.length).getValues()[0];
  enforceActorLine_(actor, String(values[COL.LINE - 1] || ''));
  var fault = cleanText_(payload.fault || payload.reason, CONFIG.MAX_TEXT);
  if (fault) sheet.getRange(row, COL.FAULT).setValue(sanitizeCell_(fault));
  applyOptionalDetails_(sheet, row, payload);
  appendRowNote_(sheet, row, 'details updated by ' + actor.name + ' @' + new Date().toISOString());
  return { ok: true, id: id, row: row };
}

function applyOptionalDetails_(sheet, row, payload) {
  var map = [
    ['needed', COL.NEEDED, 120], ['spareParts', COL.SPARE_PARTS, 500],
    ['sap', COL.SAP, 80], ['workOrder', COL.WORK_ORDER, 80],
    ['speed', COL.SPEED, 80], ['lowSpeedReason', COL.LOW_SPEED_REASON, 500],
    ['voiceText', COL.VOICE_TEXT, CONFIG.MAX_TEXT]
  ];
  map.forEach(function (item) {
    if (payload[item[0]] !== undefined && payload[item[0]] !== '') {
      sheet.getRange(row, item[1]).setValue(sanitizeCell_(cleanText_(payload[item[0]], item[2])));
    }
  });
  if (payload.photoUrl) sheet.getRange(row, COL.PHOTO_URL).setValue(sanitizeCell_(cleanUrl_(payload.photoUrl)));
}

function list_(payload, actor) {
  var sheet = getSheet_();
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return { ok: true, items: [] };
  var limit = Math.min(Math.max(Number(payload.limit) || CONFIG.LIST_DEFAULT_LIMIT, 1), CONFIG.LIST_MAX_LIMIT);
  var startRow = Math.max(2, lastRow - 1000 + 1);
  var values = sheet.getRange(startRow, 1, lastRow - startRow + 1, HEADERS.length).getValues();
  var lineFilter = cleanText_(payload.line, 20);
  if (actor.line) lineFilter = actor.line;
  var onlyOpen = payload.onlyOpen === true;
  var items = [];
  for (var i = values.length - 1; i >= 0 && items.length < limit; i--) {
    var v = values[i];
    if (!v[COL.ID - 1]) continue;
    if (lineFilter && String(v[COL.LINE - 1]) !== lineFilter) continue;
    if (onlyOpen && v[COL.RESTARTED_AT - 1]) continue;
    items.push(rowToObject_(v, startRow + i));
  }
  return { ok: true, items: items, serverTime: new Date().toISOString() };
}

function rowToObject_(v, row) {
  var notes = String(v[COL.NOTES - 1] || '');
  var coming = notes.match(/\[coming:([^@\]]+)@/g);
  var comingBy = '';
  if (coming && coming.length) comingBy = coming[coming.length - 1].replace('[coming:', '').replace('@', '');
  return {
    row: row,
    id: String(v[COL.ID - 1] || ''),
    operatingDay: dateToIso_(v[COL.OPERATING_DAY - 1]),
    line: String(v[COL.LINE - 1] || ''),
    machine: String(v[COL.MACHINE - 1] || ''),
    fault: String(v[COL.FAULT - 1] || ''),
    stopType: String(v[COL.STOP_TYPE - 1] || ''),
    planningSource: String(v[COL.PLANNING_SOURCE - 1] || ''),
    planningDecider: String(v[COL.PLANNING_DECIDER - 1] || ''),
    stoppedAt: dateToIso_(v[COL.STOPPED_AT - 1]),
    restartedAt: dateToIso_(v[COL.RESTARTED_AT - 1]),
    durationMinutes: v[COL.DURATION_MINUTES - 1] === '' ? null : Number(v[COL.DURATION_MINUTES - 1]),
    loggedBy: String(v[COL.LOGGED_BY - 1] || ''),
    loggerRole: String(v[COL.LOGGER_ROLE - 1] || ''),
    fixedBy: String(v[COL.FIXED_BY - 1] || ''),
    needed: String(v[COL.NEEDED - 1] || ''),
    comingBy: comingBy,
    open: !v[COL.RESTARTED_AT - 1]
  };
}


/* ---------------- إنتاج الساعة: قراءة عداد تراكمية ---------------- */

function canSeeProductionNotice_(actor) {
  return !!actor && PRODUCTION_NOTICE_ROLES.indexOf(actor.role) >= 0 &&
    PRODUCTION_NOTICE_EXCLUDED_ROLES.indexOf(actor.role) < 0;
}

function productionNoticeAudience_(actor) {
  if (!canSeeProductionNotice_(actor)) return { visible: false, durationMs: 0, lines: [] };
  // المشغل يرى خطه فقط؛ الإنتاج/المهندسون/الإدارة يرون الخطوط الأربعة.
  if (actor.role === 'مشغل') {
    return { visible: !!actor.line, durationMs: PRODUCTION_NOTICE_DURATION_MS, lines: actor.line ? [actor.line] : [] };
  }
  return { visible: true, durationMs: PRODUCTION_NOTICE_DURATION_MS, lines: LINES.slice() };
}

function validateHourlyProduction_(payload, actor) {
  var id = cleanId_(payload.id || payload.registrationId || payload.clientEventId);
  var clientEventId = cleanId_(payload.clientEventId || id);
  var line = cleanText_(payload.line || (actor && actor.line), 20);
  if (LINES.indexOf(line) < 0) throw httpError_('line must be Line 4, Line 5, Line 6, or Line 8', 400);
  // قراءة العداد من المشغل على خطه فقط؛ والمشغل مربوط بخط دخوله لا يكتب لغيره.
  if (actor && actor.role === 'مشغل' && !actor.line) {
    throw httpError_('operator must have one line', 403);
  }
  enforceActorLine_(actor, line);

  var counter = toNumberOrNull_(payload.counterReading !== undefined ? payload.counterReading : payload.counter);
  if (counter === null || counter < 0 || counter > 100000000) {
    throw httpError_('counterReading must be a non-negative number', 400);
  }
  var recordedAt = parseDate_(payload.recordedAt) || new Date();
  var hourEnd = parseDate_(payload.hourEnd || payload.hourEndingAt) || recordedAt;
  // لا نقبل قراءة مستقبلية بعيدة أو ساعة منتهية بعد التسجيل بفارق كبير.
  if (hourEnd.getTime() > recordedAt.getTime() + 15 * 60 * 1000) {
    throw httpError_('hourEnd cannot be after recordedAt', 400);
  }
  return {
    id: id,
    clientEventId: clientEventId,
    operatingDay: operatingDay_(hourEnd),
    hourEnd: hourEnd,
    recordedAt: recordedAt,
    line: line,
    counter: Math.round(counter),
    previousCounterHint: toNumberOrNull_(payload.previousCounter),
    resetConfirmed: payload.resetConfirmed === true,
    resetAtDayStart: payload.resetAtDayStart === true,
    lowReason: cleanText_(payload.lowReason || payload.lowProductionReason, 500),
    photoUrl: cleanUrl_(payload.photoUrl || payload.counterPhotoUrl),
    voiceText: cleanText_(payload.voiceText, CONFIG.MAX_TEXT),
    notes: cleanText_(payload.notes, CONFIG.MAX_NOTES)
  };
}

/**
 * حساب نقي قابل للاختبار محليًا.
 * previous: {counter, hourEnd(Date), cumulativeProduction} أو null.
 * المفروض على السرعة الحقيقية عن الفترة الفعلية، والمفروض التراكمي من 08:00.
 */
function calculateHourlyProduction_(data, previous) {
  var speed = TRUE_SPEEDS[data.line];
  var dayStart = operatingDayStart_(data.hourEnd);
  var periodMinutes;
  var production = null;
  var cumulative = null;
  var baselineOnly = false;

  if (previous) {
    periodMinutes = Math.max(1, Math.round((data.hourEnd.getTime() - previous.hourEnd.getTime()) / 60000));
    if (data.counter < previous.counter && !data.resetConfirmed) {
      throw httpError_('counterReading is lower than previous reading; confirm reset first', 409);
    }
    production = data.counter >= previous.counter ? data.counter - previous.counter : data.counter;
    cumulative = Number(previous.cumulativeProduction || 0) + production;
  } else if (data.previousCounterHint !== null && data.previousCounterHint !== undefined) {
    var hint = Number(data.previousCounterHint);
    if (data.counter < hint && !data.resetConfirmed) {
      throw httpError_('counterReading is lower than previous reading; confirm reset first', 409);
    }
    periodMinutes = 60;
    production = data.counter >= hint ? data.counter - hint : data.counter;
    cumulative = production;
  } else if (data.resetAtDayStart || data.resetConfirmed) {
    // العداد اتصفّر عند بداية يوم التشغيل، فالقراءة نفسها إنتاج منذ 08:00.
    periodMinutes = Math.max(1, Math.round((data.hourEnd.getTime() - dayStart.getTime()) / 60000));
    production = data.counter;
    cumulative = data.counter;
  } else {
    // أول قراءة بلا سابقة وبلا تأكيد تصفير: baseline فقط، لا نخترع إنتاج ساعة.
    periodMinutes = 60;
    baselineOnly = true;
  }

  var expectedPeriod = Math.round(speed * periodMinutes / 60);
  var elapsedMinutes = Math.max(0, Math.round((data.hourEnd.getTime() - dayStart.getTime()) / 60000));
  var expectedCumulative = Math.round(speed * elapsedMinutes / 60);
  return {
    trueSpeed: speed,
    unit: PRODUCTION_UNITS[data.line],
    periodMinutes: periodMinutes,
    production: production,
    expectedPeriod: expectedPeriod,
    periodDiff: production === null ? null : production - expectedPeriod,
    cumulativeProduction: cumulative,
    expectedCumulative: expectedCumulative,
    cumulativeDiff: cumulative === null ? null : cumulative - expectedCumulative,
    efficiency: production === null || !expectedPeriod ? null : production / expectedPeriod,
    baselineOnly: baselineOnly
  };
}

function operatingDayStart_(date) {
  var day = operatingDay_(date);
  // Africa/Cairo حاليًا UTC+2 طوال العام؛ نبني 08:00 محليًا بصيغة ISO صريحة.
  return new Date(day + 'T08:00:00+02:00');
}

function setupProductionSheet_(actor) {
  if (!canDecidePlanned_(actor) && actor.role !== 'مراقب سيستم') {
    throw httpError_('production sheet setup is allowed only for مهندس إنتاج or مدير إنتاج', 403);
  }
  var sheet = getProductionSheet_(true);
  return { ok: true, sheet: CONFIG.PRODUCTION_SHEET_NAME, headersOk: productionHeadersOk_(sheet), lastRow: sheet.getLastRow() };
}

function registerHourlyProduction_(payload, actor) {
  var data = validateHourlyProduction_(payload, actor);
  var sheet = getProductionSheet_(true);
  var existingRow = findProductionRowById_(sheet, data.id);
  if (existingRow) {
    return { ok: true, duplicate: true, id: data.id, row: existingRow, message: 'already registered; no second row written' };
  }
  var sameHour = findProductionRowByLineHour_(sheet, data.line, data.hourEnd);
  if (sameHour) {
    return { ok: true, duplicate: true, duplicateHour: true, id: data.id, existingRow: sameHour,
      message: 'hourly production already registered for this line and hour; no second row written' };
  }

  var previous = findPreviousProduction_(sheet, data.line, data.operatingDay, data.hourEnd);
  var calc = calculateHourlyProduction_(data, previous);
  var row = new Array(PRODUCTION_HEADERS.length).fill('');
  row[PCOL.ID - 1] = data.id;
  row[PCOL.OPERATING_DAY - 1] = data.operatingDay;
  row[PCOL.HOUR_END - 1] = data.hourEnd;
  row[PCOL.RECORDED_AT - 1] = data.recordedAt;
  row[PCOL.LINE - 1] = data.line;
  row[PCOL.COUNTER - 1] = data.counter;
  row[PCOL.PREVIOUS_COUNTER - 1] = previous ? previous.counter :
    (data.previousCounterHint === null ? '' : data.previousCounterHint);
  row[PCOL.HOURLY_PRODUCTION - 1] = calc.production === null ? '' : calc.production;
  row[PCOL.EXPECTED_PERIOD - 1] = calc.expectedPeriod;
  row[PCOL.PERIOD_DIFF - 1] = calc.periodDiff === null ? '' : calc.periodDiff;
  row[PCOL.CUMULATIVE_PRODUCTION - 1] = calc.cumulativeProduction === null ? '' : calc.cumulativeProduction;
  row[PCOL.EXPECTED_CUMULATIVE - 1] = calc.expectedCumulative;
  row[PCOL.CUMULATIVE_DIFF - 1] = calc.cumulativeDiff === null ? '' : calc.cumulativeDiff;
  row[PCOL.EFFICIENCY - 1] = calc.efficiency === null ? '' : calc.efficiency;
  row[PCOL.LOW_REASON - 1] = data.lowReason;
  row[PCOL.PHOTO_URL - 1] = data.photoUrl;
  row[PCOL.LOGGED_BY - 1] = actor.name;
  row[PCOL.LOGGER_ROLE - 1] = actor.role;
  row[PCOL.RESET_CONFIRMED - 1] = data.resetConfirmed || data.resetAtDayStart ? 'نعم' : 'لا';
  row[PCOL.VOICE_TEXT - 1] = data.voiceText;
  row[PCOL.NOTES - 1] = appendNote_(data.notes,
    'event:' + data.clientEventId + ' hourly by ' + actor.name +
    ' trueSpeed=' + calc.trueSpeed + '/' + calc.unit +
    (calc.baselineOnly ? ' baseline-only' : '') +
    (data.resetConfirmed ? ' reset-confirmed' : ''));

  sheet.appendRow(row.map(sanitizeCell_));
  var writtenRow = sheet.getLastRow();
  return {
    ok: true, duplicate: false, id: data.id, row: writtenRow,
    operatingDay: data.operatingDay, line: data.line,
    counterReading: data.counter, production: calc.production,
    expectedPeriod: calc.expectedPeriod, periodDiff: calc.periodDiff,
    cumulativeProduction: calc.cumulativeProduction,
    expectedCumulative: calc.expectedCumulative, cumulativeDiff: calc.cumulativeDiff,
    efficiency: calc.efficiency, baselineOnly: calc.baselineOnly,
    notice: productionNoticeAudience_(actor)
  };
}

function listHourlyProduction_(payload, actor) {
  var audience = productionNoticeAudience_(actor);
  if (!audience.visible) return { ok: true, visible: false, items: [], notice: audience };
  var sheet = getProductionSheet_(false);
  if (!sheet || sheet.getLastRow() < 2) return { ok: true, visible: true, items: [], notice: audience };
  var limit = Math.min(Math.max(Number(payload.limit) || 100, 1), 300);
  var lastRow = sheet.getLastRow();
  var startRow = Math.max(2, lastRow - 1000 + 1);
  var values = sheet.getRange(startRow, 1, lastRow - startRow + 1, PRODUCTION_HEADERS.length).getValues();
  var day = cleanText_(payload.operatingDay, 20);
  var items = [];
  for (var i = values.length - 1; i >= 0 && items.length < limit; i--) {
    var v = values[i];
    var line = String(v[PCOL.LINE - 1] || '');
    if (audience.lines.indexOf(line) < 0) continue;
    if (day && String(v[PCOL.OPERATING_DAY - 1]) !== day) continue;
    items.push(productionRowToObject_(v, startRow + i));
  }
  return { ok: true, visible: true, items: items, notice: audience, serverTime: new Date().toISOString() };
}

/** أحدث قراءة لكل خط مسموح للمستخدم؛ الواجهة تعرضها 3 ثوانٍ فقط. */
function productionNotice_(payload, actor) {
  var audience = productionNoticeAudience_(actor);
  if (!audience.visible) return { ok: true, visible: false, items: [], notice: audience };
  var listed = listHourlyProduction_({ limit: 300, operatingDay: payload.operatingDay }, actor);
  var latestByLine = {};
  listed.items.forEach(function (item) {
    if (!latestByLine[item.line]) latestByLine[item.line] = item;
  });
  return {
    ok: true, visible: true, durationMs: PRODUCTION_NOTICE_DURATION_MS,
    items: audience.lines.map(function (line) { return latestByLine[line]; }).filter(Boolean),
    notice: audience
  };
}

function productionRowToObject_(v, row) {
  return {
    row: row,
    id: String(v[PCOL.ID - 1] || ''),
    operatingDay: String(v[PCOL.OPERATING_DAY - 1] || ''),
    hourEnd: dateToIso_(v[PCOL.HOUR_END - 1]),
    recordedAt: dateToIso_(v[PCOL.RECORDED_AT - 1]),
    line: String(v[PCOL.LINE - 1] || ''),
    counterReading: Number(v[PCOL.COUNTER - 1]),
    previousCounter: v[PCOL.PREVIOUS_COUNTER - 1] === '' ? null : Number(v[PCOL.PREVIOUS_COUNTER - 1]),
    production: v[PCOL.HOURLY_PRODUCTION - 1] === '' ? null : Number(v[PCOL.HOURLY_PRODUCTION - 1]),
    expectedPeriod: Number(v[PCOL.EXPECTED_PERIOD - 1]),
    periodDiff: v[PCOL.PERIOD_DIFF - 1] === '' ? null : Number(v[PCOL.PERIOD_DIFF - 1]),
    cumulativeProduction: v[PCOL.CUMULATIVE_PRODUCTION - 1] === '' ? null : Number(v[PCOL.CUMULATIVE_PRODUCTION - 1]),
    expectedCumulative: Number(v[PCOL.EXPECTED_CUMULATIVE - 1]),
    cumulativeDiff: v[PCOL.CUMULATIVE_DIFF - 1] === '' ? null : Number(v[PCOL.CUMULATIVE_DIFF - 1]),
    efficiency: v[PCOL.EFFICIENCY - 1] === '' ? null : Number(v[PCOL.EFFICIENCY - 1]),
    lowReason: String(v[PCOL.LOW_REASON - 1] || ''),
    photoUrl: String(v[PCOL.PHOTO_URL - 1] || ''),
    loggedBy: String(v[PCOL.LOGGED_BY - 1] || ''),
    resetConfirmed: String(v[PCOL.RESET_CONFIRMED - 1] || '') === 'نعم'
  };
}

function getProductionSheet_(createIfMissing) {
  var ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  var sheet = ss.getSheetByName(CONFIG.PRODUCTION_SHEET_NAME);
  if (!sheet && createIfMissing) {
    sheet = ss.insertSheet(CONFIG.PRODUCTION_SHEET_NAME);
    sheet.getRange(1, 1, 1, PRODUCTION_HEADERS.length).setValues([PRODUCTION_HEADERS]);
    sheet.setFrozenRows(1);
  }
  if (sheet && sheet.getLastRow() === 0 && createIfMissing) {
    sheet.getRange(1, 1, 1, PRODUCTION_HEADERS.length).setValues([PRODUCTION_HEADERS]);
    sheet.setFrozenRows(1);
  }
  if (sheet && !productionHeadersOk_(sheet)) {
    throw httpError_('production sheet headers do not match expected layout: ' + CONFIG.PRODUCTION_SHEET_NAME, 500);
  }
  return sheet;
}

function productionHeadersOk_(sheet) {
  if (!sheet || sheet.getLastRow() < 1) return false;
  var headers = sheet.getRange(1, 1, 1, PRODUCTION_HEADERS.length).getDisplayValues()[0];
  return PRODUCTION_HEADERS.every(function (h, i) { return String(headers[i] || '').trim() === h; });
}

function findProductionRowById_(sheet, id) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  var ids = sheet.getRange(2, PCOL.ID, lastRow - 1, 1).getDisplayValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === id) return i + 2;
  }
  return 0;
}

function findProductionRowByLineHour_(sheet, line, hourEnd) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  var values = sheet.getRange(2, 1, lastRow - 1, PRODUCTION_HEADERS.length).getValues();
  for (var i = values.length - 1; i >= 0; i--) {
    var v = values[i];
    var existingHour = parseDate_(v[PCOL.HOUR_END - 1]);
    if (String(v[PCOL.LINE - 1]) === line && existingHour &&
        Math.abs(existingHour.getTime() - hourEnd.getTime()) < 60000) return i + 2;
  }
  return 0;
}

function findPreviousProduction_(sheet, line, operatingDay, hourEnd) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  var values = sheet.getRange(2, 1, lastRow - 1, PRODUCTION_HEADERS.length).getValues();
  var best = null;
  values.forEach(function (v) {
    if (String(v[PCOL.LINE - 1]) !== line) return;
    if (String(v[PCOL.OPERATING_DAY - 1]) !== operatingDay) return;
    var existingHour = parseDate_(v[PCOL.HOUR_END - 1]);
    if (!existingHour || existingHour.getTime() >= hourEnd.getTime()) return;
    if (!best || existingHour.getTime() > best.hourEnd.getTime()) {
      best = {
        counter: Number(v[PCOL.COUNTER - 1]),
        hourEnd: existingHour,
        cumulativeProduction: v[PCOL.CUMULATIVE_PRODUCTION - 1] === '' ? 0 : Number(v[PCOL.CUMULATIVE_PRODUCTION - 1])
      };
    }
  });
  return best;
}

/* ---------------- Actor: من دخول التطبيق، من غير رمز ---------------- */

function actorFromPayload_(payload, lenient) {
  var role = cleanText_(payload.actorRole || payload.role || '', 60);
  var name = cleanText_(payload.actorName || payload.name || payload.loggedBy || '', 120);
  var line = cleanText_(payload.actorLine || '', 20);
  if (line && LINES.indexOf(line) < 0 && /^[0-9]+$/.test(line)) line = 'Line ' + line;
  if (LINES.indexOf(line) < 0) line = '';
  if (!role) {
    // طابور قديم اتسجل قبل إلغاء الرمز: كمّل بهوية افتراضية من خط التسجيل نفسه.
    role = 'مشغل';
    if (!line && LINES.indexOf(cleanText_(payload.line || '', 20)) >= 0) line = cleanText_(payload.line, 20);
  }
  if (ROLES.indexOf(role) < 0) throw httpError_('unknown role: ' + role, 403);
  if (!name) name = role;
  if (role === 'مشغل' && !line && !lenient &&
      LINES.indexOf(cleanText_(payload.line || '', 20)) >= 0) line = cleanText_(payload.line, 20);
  return { name: name, role: role, line: line };
}

function canDecidePlanned_(actor) {
  return !!actor && PLANNED_DECISION_ROLES.indexOf(actor.role) >= 0;
}

function requireRole_(actor, roles) {
  if (!actor || roles.indexOf(actor.role) < 0) throw httpError_('role is not allowed', 403);
}

function enforceActorLine_(actor, line) {
  // المشغل مربوط بخط واحد من دخوله، لا يكتب/يغلق على خط آخر.
  if (actor && actor.line && line && actor.line !== line) {
    throw httpError_('operator is limited to ' + actor.line, 403);
  }
}

/* ---------------- Sheet helpers ---------------- */

function getSheet_() {
  var ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  var sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) throw httpError_('sheet tab not found: ' + CONFIG.SHEET_NAME, 500);
  return sheet;
}

function findRowById_(sheet, id) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  var ids = sheet.getRange(2, COL.ID, lastRow - 1, 1).getDisplayValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === id) return i + 2;
  }
  return 0;
}

function findOpenDuplicate_(sheet, line, machine) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  var startRow = Math.max(2, lastRow - 1000 + 1);
  var values = sheet.getRange(startRow, 1, lastRow - startRow + 1, HEADERS.length).getValues();
  for (var i = values.length - 1; i >= 0; i--) {
    var v = values[i];
    if (String(v[COL.LINE - 1]) === line &&
        String(v[COL.MACHINE - 1]).trim() === machine &&
        v[COL.STOPPED_AT - 1] && !v[COL.RESTARTED_AT - 1]) {
      return { id: String(v[COL.ID - 1]), row: startRow + i };
    }
  }
  return null;
}

function appendRowNote_(sheet, row, note) {
  var cell = sheet.getRange(row, COL.NOTES);
  var current = String(cell.getDisplayValue() || '');
  cell.setValue(sanitizeCell_(appendNote_(current, note)));
}

function appendNote_(current, note) {
  current = cleanText_(current, CONFIG.MAX_NOTES);
  note = cleanText_(note, 500);
  if (!current) return note;
  if (current.indexOf(note) >= 0) return current;
  return (current + ' | ' + note).slice(-CONFIG.MAX_NOTES);
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ---------------- Validation / formatting ---------------- */

function operatingDay_(date) {
  // يوم التشغيل 08:00 إلى 08:00 Africa/Cairo.
  var shifted = new Date(date.getTime() - 8 * 60 * 60 * 1000);
  return Utilities.formatDate(shifted, CONFIG.TIME_ZONE, 'yyyy-MM-dd');
}

function parseDate_(value) {
  if (!value) return null;
  if (Object.prototype.toString.call(value) === '[object Date]') {
    return isNaN(value.getTime()) ? null : value;
  }
  var d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

function dateToIso_(value) {
  var d = parseDate_(value);
  return d ? d.toISOString() : String(value || '');
}

function cleanText_(value, maxLen) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
    .trim()
    .slice(0, maxLen || CONFIG.MAX_TEXT);
}

function cleanId_(value) {
  var id = cleanText_(value, 120);
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{5,119}$/.test(id)) {
    throw httpError_('id/clientEventId must be a stable unique id (UUID recommended)', 400);
  }
  return id;
}

function cleanUrl_(value) {
  var url = cleanText_(value, 1000);
  if (!url) return '';
  if (!/^https:\/\//i.test(url)) throw httpError_('photoUrl must be https', 400);
  return url;
}

function toNumberOrNull_(value) {
  if (value === undefined || value === null || value === '') return null;
  var n = Number(value);
  if (!isFinite(n)) throw httpError_('numeric value expected', 400);
  return n;
}

function sanitizeCell_(value) {
  if (typeof value !== 'string') return value;
  // منع Formula Injection عند فتح الشيت/تصديره.
  if (/^[=+\-@\t\r]/.test(value)) return "'" + value;
  return value;
}

function httpError_(message, status) {
  var err = new Error(message);
  err.status = status || 500;
  return err;
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function jsonOrJsonp_(obj, callback) {
  callback = String(callback || '');
  if (/^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/.test(callback)) {
    return ContentService
      .createTextOutput(callback + '(' + JSON.stringify(obj) + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return json_(obj);
}


/* ===== Web Push (تنبيه والموبايل مقفول) =====
 * إرسال Push من غير حمولة: التوقيع VAPID ES256 بس، والـService Worker
 * بيجيب آخر عطل من list ويعرضه. كده ما نحتاجش تشفير aes128gcm
 * اللي Apps Script ما بيدعموش. المفتاح الخاص في Script Properties
 * باسم VAPID_PRIVATE_KEY (base64url للـd) وVAPID_PUBLIC_KEY وVAPID_SUBJECT.
 */
var PUSH_SHEET_NAME = 'اشتراكات التنبيهات';
var PUSH_HEADERS = ['endpoint', 'الاسم', 'الدور', 'الخط', 'آخر تحديث', 'userAgent'];
var PUSH_ROLES = ['مالك التطبيق', 'مهندس إنتاج', 'مهندس صيانة', 'مدير إنتاج',
  'مدير صيانة', 'مدير مصنع', 'مدير P&S', 'فني صيانة كهربية', 'فني صيانة ميكانيكية'];

function getPushSheet_() {
  var ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  var sheet = ss.getSheetByName(PUSH_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(PUSH_SHEET_NAME);
    sheet.getRange(1, 1, 1, PUSH_HEADERS.length).setValues([PUSH_HEADERS]);
  }
  return sheet;
}

function pushSubscribe_(payload, actor) {
  if (PUSH_ROLES.indexOf(actor.role) < 0) throw httpError_('push is for engineers/managers/technicians', 403);
  var endpoint = cleanText_(payload.endpoint, 2000);
  if (!/^https:\/\//.test(endpoint)) throw httpError_('endpoint must be https', 400);
  var sheet = getPushSheet_();
  var last = sheet.getLastRow();
  var row = 0;
  if (last > 1) {
    var eps = sheet.getRange(2, 1, last - 1, 1).getValues();
    for (var i = 0; i < eps.length; i++) if (String(eps[i][0]) === endpoint) { row = i + 2; break; }
  }
  var values = [endpoint, actor.name, actor.role, actor.line || '', new Date(),
    cleanText_(payload.userAgent, 300)];
  if (row) sheet.getRange(row, 1, 1, PUSH_HEADERS.length).setValues([values.map(sanitizeCell_)]);
  else sheet.appendRow(values.map(sanitizeCell_));
  return { ok: true, subscribed: true };
}

function pushUnsubscribe_(payload, actor) {
  var endpoint = cleanText_(payload.endpoint, 2000);
  var sheet = getPushSheet_();
  var last = sheet.getLastRow();
  if (last > 1) {
    var eps = sheet.getRange(2, 1, last - 1, 1).getValues();
    for (var i = eps.length - 1; i >= 0; i--) {
      if (String(eps[i][0]) === endpoint) sheet.deleteRow(i + 2);
    }
  }
  return { ok: true, unsubscribed: true };
}

/* يبعت Push فاضي لكل المشتركين؛ ما يعطّلش التسجيل لو فشل. */
function sendFaultPush_(kind) {
  try {
    var props = PropertiesService.getScriptProperties();
    var priv = props.getProperty('VAPID_PRIVATE_KEY');
    var pub = props.getProperty('VAPID_PUBLIC_KEY');
    if (!priv || !pub) return { sent: 0, skipped: 'vapid-not-configured' };
    var subject = props.getProperty('VAPID_SUBJECT') || 'mailto:aquafina-tanta@example.com';
    var sheet = getPushSheet_();
    var last = sheet.getLastRow();
    if (last < 2) return { sent: 0 };
    var rows = sheet.getRange(2, 1, last - 1, PUSH_HEADERS.length).getValues();
    var sent = 0, dead = [];
    var jwtCache = {};
    for (var i = 0; i < rows.length; i++) {
      var endpoint = String(rows[i][0] || '');
      if (!endpoint) continue;
      try {
        var aud = endpoint.match(/^https:\/\/[^\/]+/)[0];
        if (!jwtCache[aud]) jwtCache[aud] = vapidJwt_(aud, subject, priv);
        var res = UrlFetchApp.fetch(endpoint, {
          method: 'post', muteHttpExceptions: true,
          headers: {
            'Authorization': 'vapid t=' + jwtCache[aud] + ', k=' + pub,
            'TTL': '3600', 'Urgency': 'high', 'Topic': 'aquafina-fault'
          }
        });
        var code = res.getResponseCode();
        if (code >= 200 && code < 300) sent++;
        else if (code === 404 || code === 410) dead.push(i + 2);
      } catch (e) { /* اشتراك واحد بايظ ما يوقفش الباقي */ }
    }
    for (var d = dead.length - 1; d >= 0; d--) sheet.deleteRow(dead[d]);
    return { sent: sent, removed: dead.length, kind: kind || '' };
  } catch (e) {
    return { sent: 0, error: String(e && e.message ? e.message : e) };
  }
}

function b64url_(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}
function b64urlText_(text) {
  return b64url_(Utilities.newBlob(text).getBytes());
}
function bytesToBigInt_(bytes) {
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] & 0xff;
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return BigInt('0x' + (hex || '0'));
}
function bigIntToBytes32_(n) {
  var hex = n.toString(16);
  while (hex.length < 64) hex = '0' + hex;
  var out = [];
  for (var i = 0; i < 64; i += 2) out.push(parseInt(hex.substr(i, 2), 16));
  return out;
}

/* ECDSA P-256 توقيع ES256 بـBigInt + RFC6979 (HMAC من Utilities). */
function vapidJwt_(aud, subject, privB64url) {
  var header = b64urlText_(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  var payload = b64urlText_(JSON.stringify({
    aud: aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject
  }));
  var input = header + '.' + payload;
  var sig = ecdsaSignP256_(input, privB64url);
  return input + '.' + b64url_(sig);
}

function ecdsaSignP256_(message, privB64url) {
  var P = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
  var A = P - 3n;
  var N = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
  var G = [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
           BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')];
  function mod(a, m) { var r = a % m; return r < 0n ? r + m : r; }
  function inv(a, m) {
    var or_ = mod(a, m), r = m, os = 1n, s = 0n;
    while (r) { var q = or_ / r; var t = r; r = or_ - q * r; or_ = t; t = s; s = os - q * s; os = t; }
    return mod(os, m);
  }
  function add(p, q) {
    if (!p) return q; if (!q) return p;
    var x1 = p[0], y1 = p[1], x2 = q[0], y2 = q[1], l;
    if (x1 === x2) {
      if (mod(y1 + y2, P) === 0n) return null;
      l = mod(3n * x1 * x1 + A, P) * inv(2n * y1, P) % P;
    } else {
      l = mod(y2 - y1, P) * inv(mod(x2 - x1, P), P) % P;
    }
    var x3 = mod(l * l - x1 - x2, P);
    return [x3, mod(l * (x1 - x3) - y1, P)];
  }
  function mul(k, p) {
    var r = null;
    while (k) { if (k & 1n) r = add(r, p); p = add(p, p); k >>= 1n; }
    return r;
  }
  var dBytes = Utilities.base64DecodeWebSafe(privB64url);
  var d = bytesToBigInt_(dBytes);
  var hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, message);
  var z = bytesToBigInt_(hash);
  // RFC 6979
  function hmac(key, data) {
    return Utilities.computeHmacSha256Signature(data, key);
  }
  function toSigned(bytes) { return bytes.map(function (b) { return b > 127 ? b - 256 : b; }); }
  var bx = toSigned(bigIntToBytes32_(d).concat(bigIntToBytes32_(mod(z, N))));
  var v = [], k = [], i;
  for (i = 0; i < 32; i++) { v.push(1); k.push(0); }
  k = hmac(k, v.concat([0]).concat(bx)); v = hmac(k, v);
  k = hmac(k, v.concat([1]).concat(bx)); v = hmac(k, v);
  var r = 0n, s = 0n;
  while (true) {
    v = hmac(k, v);
    var cand = bytesToBigInt_(v);
    if (cand >= 1n && cand < N) {
      var R = mul(cand, G);
      r = mod(R[0], N);
      if (r) {
        s = mod(inv(cand, N) * (z + r * d), N);
        if (s) break;
      }
    }
    k = hmac(k, v.concat([0])); v = hmac(k, v);
  }
  if (s > N / 2n) s = N - s;
  return toSigned(bigIntToBytes32_(r).concat(bigIntToBytes32_(s)));
}

/* تعديل قراءة عداد — مالك/مديرين/مهندسين بس */
function updateCounterReading_(payload, actor) {
  var roles=['مالك التطبيق','مهندس إنتاج','مهندس صيانة','مدير إنتاج','مدير صيانة','مدير مصنع','مدير P&S'];
  if (roles.indexOf(actor.role)<0) throw httpError_('counter edit is for owner/managers/engineers',403);
  var sheet=getProductionSheet_(true), id=cleanText_(payload.id,100);
  var line=cleanText_(payload.line,20), hourEnd=new Date(payload.hourEnd), counter=Number(payload.counter);
  if(!(counter>=0)||isNaN(hourEnd.getTime())) throw httpError_('counter and hourEnd required',400);
  var row=findProductionRowById_(sheet,id);
  if(!row) row=findProductionRowByLineHour_(sheet,line,hourEnd);
  if(!row) throw httpError_('counter reading not found',404);
  sheet.getRange(row,PCOL.LINE).setValue(line);
  sheet.getRange(row,PCOL.HOUR_END).setValue(hourEnd);
  sheet.getRange(row,PCOL.COUNTER).setValue(counter);
  sheet.getRange(row,PCOL.CUMULATIVE_PRODUCTION).setValue(counter);
  var prev=sheet.getRange(row,PCOL.PREVIOUS_COUNTER).getValue();
  if(prev!==''&&prev!==null) sheet.getRange(row,PCOL.HOURLY_PRODUCTION).setValue(counter-Number(prev));
  var notes=String(sheet.getRange(row,PCOL.NOTES).getValue()||'');
  sheet.getRange(row,PCOL.NOTES).setValue(notes+' | counter edited by '+actor.name+' to '+counter);
  return {ok:true,updated:true,row:row,line:line,counter:counter};
}
