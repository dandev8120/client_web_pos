export interface PromotionSchedule {
  isActive?: boolean;
  timeDepth?: string;
  timeType?: string;
  isRecurring?: boolean;
  recurringType?: string;
  selectedYears?: number[];
  selectedQuarters?: string[];
  selectedMonths?: number[];
  selectedDays?: number[];
  selectedWeekdays?: string[];
  startHour?: string;
  endHour?: string;
}

/** The POS and campaign editor use the same recurrence and opening-hour rules. */
export function isPromoExpired(promo: PromotionSchedule | null | undefined, now = new Date()): boolean {
  if (!promo) return false;
  if (promo.isActive === false) return true;
  const hour = now.toTimeString().substring(0, 5);
  const depth = promo.timeDepth || (promo.timeType === 'always' ? 'always' : 'date_range');
  if (depth === 'always') return outsideHours(promo, hour);
  const recurring = promo.isRecurring === true;
  const recurrence = promo.recurringType || 'yearly';
  if ((!recurring || recurrence === 'daily') && excludesValue(promo.selectedYears, now.getFullYear())) return true;
  if (
    (!recurring || ['yearly', 'daily'].includes(recurrence)) &&
    excludesValue(promo.selectedQuarters, `Q${Math.floor(now.getMonth() / 3) + 1}`)
  )
    return true;
  if (
    (!recurring || ['yearly', 'quarterly', 'daily'].includes(recurrence)) &&
    excludesValue(promo.selectedMonths, now.getMonth() + 1)
  )
    return true;
  if (!matchesDay(promo, now)) return true;
  return outsideHours(promo, hour);
}

function excludesValue<T>(selection: T[] | undefined, value: T): boolean {
  return Boolean(selection?.length && !selection.includes(value));
}

function outsideHours(promo: PromotionSchedule, hour: string): boolean {
  return Boolean((promo.startHour && hour < promo.startHour) || (promo.endHour && hour > promo.endHour));
}

function matchesDay(promo: PromotionSchedule, now: Date): boolean {
  const hasDays = Boolean(promo.selectedDays?.length);
  const hasWeekdays = Boolean(promo.selectedWeekdays?.length);
  if (!hasDays && !hasWeekdays) return true;
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][now.getDay()];
  return Boolean(
    (hasDays && promo.selectedDays?.includes(now.getDate())) ||
    (hasWeekdays && promo.selectedWeekdays?.includes(weekday)),
  );
}
