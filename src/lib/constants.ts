import type { Status } from './types';

// Hourly slots (lunch break 12:00 PM). If you change these, update the list in the
// check_booking_slot() function in Supabase too.
export const TIME_SLOTS = ['8:00 AM', '9:00 AM', '10:00 AM', '11:00 AM', '1:00 PM', '2:00 PM', '3:00 PM', '4:00 PM', '5:00 PM'];

// How far ahead customers can book (days). Also enforced in the database.
export const MAX_ADVANCE_DAYS = 90;

// Days the shop is closed every week: 0 = Sunday ... 6 = Saturday. Example: [0] closes on Sundays.
// Must match shop_closed_weekdays() in Supabase. One-off closed days (holidays) are
// managed by staff in the app (shop_closures table).
export const CLOSED_WEEKDAYS: number[] = [];
export const SERVICE_INTERVAL_KM = 3000;
export const MIN_PASSWORD = 8;

// TESTING ONLY: lets a staff account preview the customer screens.
// Set to false before the final demo / deployment.
export const DEV_VIEW_SWITCH = false;


export const ACTIVE_STATUSES: Status[] = ['Pending', 'In Progress', 'Delayed'];
export const CLOSED_STATUSES: Status[] = ['Completed', 'Cancelled', 'No-show'];

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
