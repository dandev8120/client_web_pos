import seedSchedulesJson from '@/seed/seedReportSchedules.json';
import { VIETNAM_TIME_ZONE, VIETNAM_OFFSET_MS, vietnamDate } from '@/utils/reportScheduleTime';
import { STORAGE_KEYS } from '@/constants/storageKeys';

const SHORT_INTERVALS_MS = new Map<unknown, 1_000 | 60_000 | 3_600_000>([
  ['secondly', 1_000],
  ['minutely', 60_000],
  ['hourly', 3_600_000],
]);

const RECENT_DAY_COUNTS = new Map<unknown, 3 | 7>([
  ['last_3_days', 3],
  ['last_7_days', 7],
]);

export type ReportScheduleKind = 'receipt' | 'invoice' | 'payment' | 'voucher';
export type ReportScheduleFrequency =
  'once' | 'secondly' | 'minutely' | 'hourly' | 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';
export type ReportPeriodPreset =
  | 'today'
  | 'yesterday'
  | 'previous_week'
  | 'previous_month'
  | 'previous_quarter'
  | 'this_quarter'
  | 'last_3_days'
  | 'last_7_days'
  | 'this_week'
  | 'this_month'
  | 'month_to_date'
  | 'fixed_range';

export interface ReportWorkflowNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: {
    kind: 'trigger' | 'filter' | 'export' | 'email';
    label: string;
    detail?: string;
  };
}

export interface ReportWorkflowEdge {
  id: string;
  source: string;
  target: string;
}

export interface ReportScheduleFilter {
  maSites?: string[];
  receiptReportType?: number;
  invoiceReportType?: number;
  maLH?: string;
  maVV?: string;
  maHH?: string;
  maBC?: string;
  codes?: string[];
  thucThuMin?: number | null;
  thucThuMax?: number | null;
}

export interface ReportSchedule {
  key: string;
  name: string;
  description?: string;
  reportKind: ReportScheduleKind;
  filters: ReportScheduleFilter;
  recipients: string[];
  frequency: ReportScheduleFrequency;
  interval: number;
  startDate: string;
  time: string;
  timeZone: string;
  reportPeriod: ReportPeriodPreset;
  reportFrom?: string | null;
  reportTo?: string | null;
  weekdays?: number[];
  weekday?: number | null;
  monthDay?: number | null;
  month?: number | null;
  cron: string;
  active: boolean;
  lastRunAt?: string | null;
  lastStatus?: 'SUCCESS' | 'FAILED' | null;
  workflow: {
    nodes: ReportWorkflowNode[];
    edges: ReportWorkflowEdge[];
  };
}

export interface ReportScheduleRequest {
  name: string;
  description?: string;
  reportKind: ReportScheduleKind;
  filters: ReportScheduleFilter;
  recipients: string[];
  frequency: ReportScheduleFrequency;
  interval?: number;
  startDate?: string;
  time: string;
  timeZone?: string;
  reportPeriod?: ReportPeriodPreset;
  weekdays?: number[];
  weekday?: number | null;
  monthDay?: number | null;
  month?: number | null;
  active: boolean;
}

const LOCAL_STORAGE_KEY = STORAGE_KEYS.REPORT_SCHEDULES;

function normalize(raw: any, index: number): ReportSchedule {
  return {
    key: String(raw.key ?? `sch-${Date.now()}-${index}`),
    name: String(raw.name ?? `Lịch ${index + 1}`),
    description: String(raw.description ?? ''),
    reportKind: (['receipt', 'invoice', 'payment', 'voucher'].includes(raw.reportKind)
      ? raw.reportKind
      : 'receipt') as ReportScheduleKind,
    filters: {
      maSites: Array.isArray(raw.filters?.maSites) ? raw.filters.maSites.map(String) : [],
      receiptReportType: raw.filters?.receiptReportType,
      invoiceReportType: raw.filters?.invoiceReportType,
      maLH: raw.filters?.maLH || undefined,
      maVV: raw.filters?.maVV || undefined,
      maHH: raw.filters?.maHH || undefined,
      maBC: raw.filters?.maBC || undefined,
      codes: Array.isArray(raw.filters?.codes) ? raw.filters.codes.map(String) : [],
      thucThuMin: raw.filters?.thucThuMin ?? null,
      thucThuMax: raw.filters?.thucThuMax ?? null,
    },
    recipients: Array.isArray(raw.recipients) ? raw.recipients.map(String) : [],
    frequency: (['once', 'secondly', 'minutely', 'hourly', 'daily', 'weekdays', 'weekly', 'monthly', 'quarterly', 'yearly'].includes(
      raw.frequency,
    )
      ? raw.frequency
      : 'daily') as ReportScheduleFrequency,
    interval: Math.max(1, Math.trunc(Number(raw.interval) || 1)),
    startDate: String(raw.startDate ?? vietnamDate()),
    time: String(raw.time ?? '07:00:00'),
    timeZone: raw.timeZone || VIETNAM_TIME_ZONE,
    reportPeriod: ([
      'today',
      'yesterday',
      'previous_week',
      'previous_month',
      'previous_quarter',
      'this_quarter',
      'last_3_days',
      'last_7_days',
      'this_week',
      'this_month',
      'month_to_date',
      'fixed_range',
    ].includes(raw.reportPeriod)
      ? raw.reportPeriod
      : 'yesterday') as ReportPeriodPreset,
    reportFrom: raw.reportFrom ?? null,
    reportTo: raw.reportTo ?? null,
    weekdays: Array.isArray(raw.weekdays) && raw.weekdays.length ? [...new Set<number>(raw.weekdays.filter((d: unknown) => Number.isInteger(d) && Number(d) >= 0 && Number(d) <= 6))] : [1, 2, 3, 4, 5],
    weekday: raw.weekday ?? null,
    monthDay: raw.monthDay ?? null,
    month: raw.month ?? null,
    cron: String(raw.cron ?? ''),
    active: Boolean(raw.active ?? true),
    lastRunAt: raw.lastRunAt ?? null,
    lastStatus: raw.lastStatus ?? null,
    workflow: {
      nodes: Array.isArray(raw.workflow?.nodes) ? raw.workflow.nodes : [],
      edges: Array.isArray(raw.workflow?.edges) ? raw.workflow.edges : [],
    },
  };
}

type ScheduleTiming = Pick<ReportSchedule, 'frequency' | 'time'> &
  Partial<Pick<ReportSchedule, 'weekday' | 'weekdays' | 'monthDay' | 'month' | 'interval' | 'startDate' | 'timeZone'>>;

export function buildCron(schedule: ScheduleTiming): string {
  const { frequency, time, weekday, monthDay, month, interval = 1, startDate = '',
    weekdays = [1, 2, 3, 4, 5] } = schedule;
  const [hh, mm, ss] = String(time || '07:00:00')
    .split(':')
    .map((s) => Number(s) || 0);
  if (frequency === 'once') return `one-time ${startDate} ${time} UTC+7`;
  if (frequency === 'secondly') return `${ss}/${interval} * * * * *`;
  if (frequency === 'minutely') return ['*/' + interval, '*', '*', '*', '*'].join(' ');
  if (frequency === 'hourly') return [mm, '*/' + interval, '*', '*', '*'].join(' ');
  if (frequency === 'weekdays') return `${mm} ${hh} * * ${weekdays.join(",")}`;
  if (frequency === 'weekly') return `${mm} ${hh} * * ${weekday ?? 1}`;
  if (frequency === 'monthly') return `${mm} ${hh} ${monthDay ?? 1} */${interval} *`;
  if (frequency === 'quarterly') {
    const firstMonth = ((Number(startDate.slice(5, 7)) || 1) - 1) % 3 + 1;
    return [mm, hh, monthDay ?? 1, Array.from({ length: 4 }, (_, i) => firstMonth + i * 3).join(','), '*'].join(' ');
  }
  if (frequency === 'yearly') return `${mm} ${hh} ${monthDay ?? 1} ${month ?? 1} */${interval}`;
  return `${mm} ${hh} */${interval} * *`;
}

function getNextRunWallClock(
  schedule: Pick<ReportSchedule, 'frequency' | 'time' | 'weekday' | 'monthDay'> &
    Partial<Pick<ReportSchedule, 'interval' | 'startDate' | 'month' | 'weekdays'>>,
  from = new Date(),
): Date {
  const [hour = 0, minute = 0, second = 0] = schedule.time.split(':').map(Number);
  const [year, month, day] = (schedule.startDate || from.toISOString().slice(0, 10)).split('-').map(Number);
  const anchor = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (schedule.frequency === 'once') return anchor;
  const every = Math.max(1, Math.trunc(schedule.interval || 1));
  const unit = SHORT_INTERVALS_MS.get(schedule.frequency) ?? 0;
  if (unit)
    return from < anchor
      ? anchor
      : new Date(
          anchor.getTime() + (Math.floor((from.getTime() - anchor.getTime()) / (unit * every)) + 1) * unit * every,
        );
  const anchorDay = Date.UTC(year, month - 1, day);
  const anchorWeek = anchorDay - ((new Date(anchorDay).getUTCDay() + 6) % 7) * 86_400_000;
  for (let offset = 0; offset <= 36525; offset += 1) {
    const candidate = new Date(Date.UTC(year, month - 1, day + offset, hour, minute, second));
    const deltaDays = Math.floor(
      (Date.UTC(candidate.getUTCFullYear(), candidate.getUTCMonth(), candidate.getUTCDate()) - anchorDay) / 86_400_000,
    );
    const deltaMonths = (candidate.getUTCFullYear() - year) * 12 + candidate.getUTCMonth() - (month - 1);
    const deltaWeeks = Math.floor(
      (Date.UTC(candidate.getUTCFullYear(), candidate.getUTCMonth(), candidate.getUTCDate()) -
        ((candidate.getUTCDay() + 6) % 7) * 86_400_000 -
        anchorWeek) /
        (7 * 86_400_000),
    );
    const matches =
      (schedule.frequency === 'daily' && deltaDays % every === 0) ||
      (schedule.frequency === 'weekdays' && (schedule.weekdays ?? [1, 2, 3, 4, 5]).includes(candidate.getUTCDay())) ||
      (schedule.frequency === 'weekly' &&
        deltaWeeks >= 0 &&
        deltaWeeks % every === 0 &&
        candidate.getUTCDay() === (schedule.weekday ?? anchor.getUTCDay())) ||
      (schedule.frequency === 'monthly' &&
        deltaMonths >= 0 &&
        deltaMonths % every === 0 &&
        candidate.getUTCDate() === (schedule.monthDay ?? anchor.getUTCDate())) ||
      (schedule.frequency === 'quarterly' && deltaMonths >= 0 && deltaMonths % 3 === 0 &&
        candidate.getUTCDate() === (schedule.monthDay ?? anchor.getUTCDate())) ||
      (schedule.frequency === 'yearly' &&
        candidate.getUTCFullYear() >= year &&
        (candidate.getUTCFullYear() - year) % every === 0 &&
        candidate.getUTCMonth() === (schedule.month ?? anchor.getUTCMonth() + 1) - 1 &&
        candidate.getUTCDate() === (schedule.monthDay ?? anchor.getUTCDate()));
    if (matches && candidate > from) return candidate;
  }
  throw new Error('Unable to calculate next UTC run.');
}

export function getNextRunUtc(
  schedule: Parameters<typeof getNextRunWallClock>[0] & Partial<Pick<ReportSchedule, 'timeZone'>>,
  from = new Date(),
): Date {
  const offset = schedule.timeZone === 'UTC' ? 0 : VIETNAM_OFFSET_MS;
  return new Date(getNextRunWallClock(schedule, new Date(from.getTime() + offset)).getTime() - offset);
}

function quarterPeriod(today: Date, previous: boolean): [Date, Date] {
  const quarter = Math.floor(today.getUTCMonth() / 3) * 3;
  const month = previous ? quarter - 3 : quarter;
  return [new Date(Date.UTC(today.getUTCFullYear(), month, 1)),
    previous ? new Date(Date.UTC(today.getUTCFullYear(), month + 3, 0)) : today];
}

export function resolveReportPeriodUtc(
  preset: ReportPeriodPreset,
  runAt: Date,
  fixedRange?: [string, string],
  timeZone = VIETNAM_TIME_ZONE,
): [string, string] {
  if (preset === 'fixed_range') return fixedRange ?? ['', ''];
  runAt = new Date(runAt.getTime() + (timeZone === 'UTC' ? 0 : VIETNAM_OFFSET_MS));
  const today = new Date(Date.UTC(runAt.getUTCFullYear(), runAt.getUTCMonth(), runAt.getUTCDate()));
  const addDays = (date: Date, days: number) => {
    const next = new Date(date);
    next.setUTCDate(next.getUTCDate() + days);
    return next;
  };
  let from: Date;
  let to: Date;
  if (preset === 'today') {
    from = today;
    to = today;
  } else if (preset === 'previous_quarter' || preset === 'this_quarter') {
    [from, to] = quarterPeriod(today, preset === 'previous_quarter');
  } else if (preset === 'previous_month') {
    from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
    to = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0));
  } else if (preset === 'previous_week') {
    const daysSinceMonday = (today.getUTCDay() + 6) % 7;
    to = addDays(today, -daysSinceMonday - 1);
    from = addDays(to, -6);
  } else if (preset === 'month_to_date') {
    from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    to = addDays(today, -1);
  } else if (preset === 'this_month') {
    from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    to = today;
  } else if (preset === 'this_week') {
    from = addDays(today, -((today.getUTCDay() + 6) % 7));
    to = today;
  } else {
    const count = RECENT_DAY_COUNTS.get(preset) ?? 1;
    to = preset === 'yesterday' ? addDays(today, -1) : today;
    from = addDays(to, -(count - 1));
  }
  const format = (date: Date) => date.toISOString().slice(0, 10);
  return [format(from), format(to)];
}

function newKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return `sch-${crypto.randomUUID().slice(0, 8)}`;
  return `sch-${Date.now()}`;
}

export class ReportScheduleService {
  public getSchedules(): ReportSchedule[] {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.map((item, idx) => normalize(item, idx));
        }
      }
    } catch (e) {
      console.warn('Failed to parse cached report schedules, loading from seed file', e);
    }
    const seedMapped = (seedSchedulesJson as any[]).map((item, idx) => normalize(item, idx));
    this.saveSchedules(seedMapped);
    return seedMapped;
  }

  public saveSchedules(schedules: ReportSchedule[]): void {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(schedules));
    } catch (e) {
      console.error('Failed to save report schedules to localStorage', e);
    }
  }

  public createSchedule(dto: ReportScheduleRequest): ReportSchedule {
    const schedules = this.getSchedules();
    const item: ReportSchedule = {
      key: newKey(),
      name: dto.name,
      description: dto.description ?? '',
      reportKind: dto.reportKind,
      filters: { ...dto.filters },
      recipients: [...dto.recipients],
      frequency: dto.frequency,
      interval: Math.max(1, Math.trunc(dto.interval || 1)),
      startDate: dto.startDate || vietnamDate(),
      time: dto.time.length === 5 ? `${dto.time}:00` : dto.time,
      timeZone: dto.timeZone || VIETNAM_TIME_ZONE,
      reportPeriod: dto.reportPeriod ?? 'yesterday',
      weekdays: dto.weekdays ?? [1, 2, 3, 4, 5],
      weekday: dto.weekday ?? null,
      monthDay: dto.monthDay ?? null,
      month: dto.month ?? null,
      cron: '',
      active: dto.active,
      lastRunAt: null,
      lastStatus: null,
      workflow: {
        nodes: [],
        edges: [],
      },
    };
    item.cron = buildCron(item);
    this.saveSchedules([item, ...schedules]);
    return item;
  }

  public updateSchedule(key: string, updates: Partial<ReportSchedule>): ReportSchedule | null {
    const schedules = this.getSchedules();
    let updated: ReportSchedule | null = null;
    const next = schedules.map((s) => {
      if (s.key !== key) return s;
      const next = { ...s, ...updates, key: s.key };
      next.cron = buildCron(next);
      updated = next;
      return updated;
    });
    if (updated) this.saveSchedules(next);
    return updated;
  }

  public deleteSchedule(key: string): boolean {
    const schedules = this.getSchedules();
    const filtered = schedules.filter((s) => s.key !== key);
    if (filtered.length !== schedules.length) {
      this.saveSchedules(filtered);
      return true;
    }
    return false;
  }

  public toggleSchedule(key: string): ReportSchedule | null {
    const current = this.getSchedules().find((s) => s.key === key);
    if (!current) return null;
    return this.updateSchedule(key, { active: !current.active });
  }


}

export const reportScheduleService = new ReportScheduleService();
