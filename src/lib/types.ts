export type Status = 'Pending' | 'In Progress' | 'Delayed' | 'Completed' | 'Cancelled' | 'No-show';
export type Role = 'customer' | 'staff' | 'mechanic';
export type Screen = 'home' | 'book' | 'track' | 'history' | 'garage' | 'overview' | 'jobs' | 'services' | 'customers';

export type Profile = { id: string; email: string; full_name: string; role: Role; phone: string; address: string; avatar_path: string }; // avatar_path: '' or a file in the avatars bucket
export type Motorcycle = { id: string; owner_id: string; model: string; plate: string; odometer: number; next_service_km: number; photo_path: string }; // photo_path: '' or a file in the bike-photos bucket
export type Service = { id: string; title: string; price: number; active: boolean };
export type Day = { key: string; month: string; num: number; weekday: string };

// One service on a booking, as it was priced when booked.
export type BookedService = { id: string; title: string; price: number };

export type Booking = {
  id: string;
  ticket: string;
  customer_id: string | null; // null for a guest walk-in (no account)
  motorcycle_id: string | null; // null for a guest walk-in
  service_id: string; // the first service
  services: BookedService[]; // every service booked (snapshot of name and price)
  service_title: string; // all service names joined with " + "
  price: number; // total of the services
  service_date: string;
  time_slot: string;
  notes: string;
  status: Status;
  delay_reason: string;
  mechanic_notes: string;
  final_price: number | null;
  final_odometer: number | null;
  assigned_mechanic_id: string | null;
  cancel_reason: string;
  walk_in_name: string; // guest walk-in details ('' for registered customers)
  walk_in_phone: string;
  walk_in_bike: string;
  walk_in_plate: string;
  booked_by: string | null; // who created the booking (the customer, or staff for walk-ins)
  reminded_at: string | null;
  payment_method: PaymentMethod | ''; // '' = not paid yet; recorded by staff once the job is completed
  paid_at: string | null; // set by the database with payment_method
  paid_by: string | null;
  payment_ref: string; // PayMongo payment id when paid online ('' otherwise)
  // One discount per job (see supabase/migrations/..._discounts.sql)
  discount_kind: DiscountKind;
  discount_code: string; // promo code, or the senior citizen / PWD ID number
  discount_percent: number; // % off the bill
  discount_amount: number; // fixed pesos off (promo codes)
  discount_total: number | null; // pesos taken off, set when the job is completed
  created_at: string;
  updated_at: string;
  // For guest walk-ins useAppData fills these two from the walk_in_* columns (odometer 0, no email).
  motorcycles: { model: string; plate: string; odometer: number } | null;
  profiles: { full_name: string; email: string; phone: string; address: string; avatar_path?: string } | null; // the customer
  mechanic: { full_name: string; avatar_path?: string } | null; // null when unassigned or not visible to this user
};

export type DiscountKind = '' | 'promo' | 'senior' | 'pwd' | 'loyalty';

// A promo code (staff manage these; customers enter one when booking).
export type PromoCode = {
  code: string;
  description: string;
  percent_off: number | null;
  amount_off: number | null;
  starts_on: string | null;
  ends_on: string | null;
  max_uses: number | null;
  once_per_customer: boolean;
  active: boolean;
  created_at: string;
};
// The terms of a code the customer entered (check_promo()).
export type PromoTerms = { code: string; description: string; percent_off: number | null; amount_off: number | null };

// A photo on a job (private bucket "job-photos", path <booking id>/<file>).
export type PhotoKind = 'before' | 'after' | 'issue';
export type BookingPhoto = {
  id: string;
  booking_id: string;
  item_id: string | null; // the part/labour line it shows, if any
  path: string;
  kind: PhotoKind;
  caption: string;
  uploaded_by: string | null;
  created_at: string;
};

export type PaymentMethod = 'cash' | 'gcash' | 'maya' | 'card' | 'other';

// An extra part or labour line on a job (on top of the booked service price).
// On a registered customer's job it waits for the customer's approval; only
// approved items count towards the total.
export type Approval = 'pending' | 'approved' | 'declined';
export type BookingItem = {
  id: string;
  booking_id: string;
  kind: 'part' | 'labour';
  description: string;
  qty: number;
  unit_price: number;
  approval: Approval;
  decided_at: string | null;
  decided_by: string | null;
  added_by: string | null;
  created_at: string;
};
// A customer's rating of a completed booking (one per booking, cannot be edited).
export type Review = { booking_id: string; customer_id: string; rating: number; comment: string; created_at: string };

// Shop-wide settings edited by staff (one row).
export type ShopSettings = {
  slot_capacity: number; // bikes the shop takes per time slot
  loyalty_every: number; // every Nth completed visit gets loyalty_percent off (0 = off)
  loyalty_percent: number;
  senior_pwd_percent: number; // senior citizen / PWD discount
};

// kind: '' opens the booking, 'message' its conversation, 'waitlist' the Book screen.
export type Notice = { id: string; user_id: string; booking_id: string | null; subject: string; created_at: string; read_at: string | null; kind: '' | 'message' | 'waitlist' };

// One message in a booking's conversation (customer, front desk, assigned mechanic).
// image_path: optional photo in the private chat-photos bucket. delivered_at /
// read_at: when the other side (customer vs shop) received / read it.
export type Message = {
  id: string;
  booking_id: string;
  sender_id: string | null;
  body: string;
  image_path: string | null;
  created_at: string;
  delivered_at: string | null;
  read_at: string | null;
};

// A problem on a motorcycle: a concern the rider reported from the Garage, or a
// finding logged by the shop. status: open (needs attention) -> scheduled
// (linked to a booking) -> resolved. photo_path: '' or a file in bike-photos
// (in demo mode, 'local:<uri>' for a photo that was never uploaded).
export type IssueSource = 'rider' | 'shop';
export type IssueStatus = 'open' | 'scheduled' | 'resolved';
export type IssueCategory = 'engine' | 'brakes' | 'tires' | 'electrical' | 'fluids' | 'chain' | 'other';
export type BikeIssue = {
  id: string;
  motorcycle_id: string;
  source: IssueSource;
  category: IssueCategory;
  title: string;
  details: string;
  status: IssueStatus;
  photo_path: string;
  booking_id: string | null;
  reported_by: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
};

// A customer waiting for a full time slot to open.
export type WaitlistEntry = { id: string; customer_id: string; service_date: string; time_slot: string; created_at: string };

// One change recorded by the database (staff only). For updates, changes maps
// each column to [old, new]; inserts and deletes hold a copy of the row.
export type AuditEntry = {
  id: number;
  table_name: string;
  row_id: string;
  booking_id: string | null;
  actor_id: string | null;
  action: 'insert' | 'update' | 'delete';
  changes: Record<string, unknown>;
  created_at: string;
  actor: { full_name: string } | null;
};
export type TakenSlot = { service_date: string; time_slot: string };
export type Closure = { day: string; reason: string }; // a one-off closed day (holiday)
export type Flash = { type: 'error' | 'ok'; text: string };

// Booking a repair for a motorcycle's issues (Garage -> Book).
export type BookFor = { bikeId: string; issueIds: string[] };
export type GoOptions = { serviceId?: string; bookingId?: string; bookFor?: BookFor };

// Everything a screen needs, passed down from AppShell as one prop.
export type AppCtx = {
  profile: Profile;
  isStaff: boolean; // front desk / admin
  isMechanic: boolean;
  people: Profile[]; // every account (staff only; empty for others)
  bookings: Booking[];
  bikes: Motorcycle[];
  notices: Notice[];
  services: Service[];
  takenSlots: TakenSlot[];
  closures: Closure[]; // upcoming closed days
  settings: ShopSettings;
  items: BookingItem[]; // parts and labour on the bookings this user can see
  reviews: Review[]; // ratings on the bookings this user can see
  photos: BookingPhoto[]; // job photos on the bookings this user can see
  promos: PromoCode[]; // staff only (empty for others)
  waitlist: WaitlistEntry[]; // this customer's upcoming waitlist entries
  issues: BikeIssue[]; // issues on the motorcycles this user can see
  issuesDemo: boolean; // the bike_issues table is missing: issues are sample data kept on this device
  activeBookings: Booking[];
  completedBookings: Booking[];
  closedBookings: Booking[]; // completed, cancelled and no-show
  sync: () => Promise<void>;
  say: (type: 'error' | 'ok', text: string) => void;
  go: (screen: Screen, opts?: GoOptions) => void;
  openNotices: () => void; // opens the notifications panel (same as the bell)
  openThread: (bookingId: string) => void; // opens a booking's conversation
  scrollTop: () => void; // scrolls the current tab back to the top (in-tab page changes)
  bookServiceId: string | null; // service picked from Home's quick book, preselected in BookScreen
  bookFor: BookFor | null; // motorcycle (and issues) picked in the Garage, preselected in BookScreen
  focusBookingId: string | null; // booking to open on arrival (e.g. from a notification)
};
