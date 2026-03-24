# Society Subscription Project Flow

This project is a full-stack society billing system built for two user groups:

- Admins, who manage flats, subscription plans, monthly billing, reports, and notifications
- Residents, who view bills, pay online, and track payment history

The application is split into a Next.js frontend and a Node.js/Express backend with PostgreSQL as the database.

## 1. High-Level Structure

### Frontend

The frontend is built with Next.js App Router. It provides separate flows for admin and resident users.

- `frontend/app/admin/*` contains admin pages such as dashboard, flats, subscriptions, monthly records, reports, payment entry, and notifications
- `frontend/app/*` contains resident pages such as dashboard, subscriptions, pay-now, and profile
- `frontend/components/*` contains shared UI elements and navigation components
- `frontend/services/*` handles API calls, auth token access, FCM registration, and route guards

The frontend mainly works as a thin client. Most business rules are enforced on the backend, while the UI focuses on collecting input, showing state, and refreshing data after actions.

### Backend

The backend is an Express application organized by responsibility.

- `routes/` defines API endpoints
- `controllers/` contains request handling and business logic
- `queries/` contains SQL query strings
- `services/` contains reusable modules such as JWT, email, Razorpay, Firebase, and history tracking
- `middleware/` handles authentication, role checks, async wrappers, and error formatting
- `database/` contains schema and migration files

`backend/app.js` wires the middleware and route groups:

- `/api/admin`
- `/api/user`
- `/api/payments`
- `/auth`

## 2. Core Data Model

The main tables are:

- `societies`: stores society details
- `users`: stores admins and residents
- `flats`: stores flat-level information
- `subscription_plans`: stores monthly charges by flat type and effective period
- `monthly_records`: stores generated bills for a flat, month, and year
- `payments`: stores completed payment records
- `notifications` and `notification_recipients`: store announcement data
- history tables such as `flat_society_assignments`, `flat_ownership_history`, and `flat_resident_assignments` preserve movement over time

The design is centered around one idea: a flat is the billing unit. Every payment and monthly bill is linked to a flat, month, and year.

## 3. Authentication and Access Flow

There are two main login paths:

- Admin login
- Resident login

After successful login, the backend issues a JWT. The frontend stores the token and sends it with authenticated API requests.

Access control is enforced in middleware:

- unauthenticated requests are rejected
- admin-only routes require the `admin` role
- resident routes are scoped to the resident's assigned flat

This keeps the permission logic centralized instead of repeating checks inside every page.

## 4. Admin Flow

### Flat Management

The admin can create, update, and deactivate flats.

When a flat is created:

1. Input is validated on the backend
2. The backend checks for duplicate active flat numbers
3. The flat is inserted into the `flats` table
4. If a resident is assigned, the user-to-flat relation is updated
5. Ownership and assignment history entries are created when relevant
6. The system may create the current month's pending bill if the flat is already billable

This means flat creation is not just a simple insert. It can also trigger history updates and initial billing setup.

### Subscription Plan Management

Admins define monthly amounts by flat type and effective date.

The backend prevents invalid or overlapping plan ranges. This is important because billing for any month depends on the plan that was active in that period.

### Monthly Bill Generation

Admins can generate bills for a selected month.

The monthly generation flow is:

1. Fetch active flats
2. Skip flats that are not billable for that month
3. Resolve the correct subscription plan for each flat type
4. Insert records into `monthly_records`
5. Leave status as pending until payment is recorded

There is also a gap-filling flow for generating pending bills for historical missing periods.

### Manual Payment Entry

Admins can mark offline payments through the payment entry page.

The flow is:

1. Admin selects a billing month
2. The system loads flats and pending records
3. If the bill for that month does not exist yet, the backend can create it first
4. The payment is inserted into `payments`
5. The matching monthly record is marked as paid

This is useful for cash, UPI, or bank transfers recorded outside the online checkout flow.

### Reports and Notifications

Admins can:

- view collection summaries
- download monthly and yearly reports
- send announcements to all residents or selected users

Notifications are stored in the database and can also connect to Firebase Cloud Messaging where configured.

## 5. Resident Flow

Residents have a simpler flow built around visibility and payment.

### Dashboard

The dashboard gives the resident a summary of:

- current pending amount
- paid amount
- number of pending bills
- recent status

### Subscription and Bill View

Residents can open a month-wise view of their bills. The backend resolves the bill for the resident's flat and returns the details for that period.

### Online Payment Flow

Residents can pay online using Razorpay.

The payment flow is:

1. Resident requests an order for a month and year
2. Backend verifies that the bill belongs to the resident's flat and is still unpaid
3. Razorpay order is created
4. After payment, the frontend sends verification details
5. Backend verifies the signature
6. A payment row is inserted
7. The monthly record is marked paid

This keeps the payment state controlled by the backend rather than trusting the client.

## 6. Why the Project Is Structured This Way

The project separates concerns clearly:

- frontend handles presentation and user interaction
- controllers handle business rules
- queries keep SQL organized
- services manage external integrations and reusable logic

This makes the code easier to explain, test, and extend.

For example:

- adding a new admin page mostly affects the frontend and one route/controller pair
- changing a billing rule mainly affects controller and service logic
- changing the database structure is isolated to schema, migrations, and related queries

## 7. What an Interviewer Should Notice

The main strengths of the project are:

- role-based separation between admin and resident flows
- billing logic tied to flat history and effective subscription plans
- support for both online and manual payments
- preservation of ownership and resident history instead of overwriting records
- test coverage for the core business workflows

From an engineering perspective, the project is not only CRUD. It has domain rules around time-based billing, payment validation, historical state, and permission boundaries.

## 8. Typical Request Lifecycle

A normal request follows this path:

1. User action on the frontend
2. API call through a service helper
3. Route match in Express
4. Auth and role middleware
5. Controller execution
6. Query or service calls
7. PostgreSQL read/write
8. JSON response back to the UI

This consistent flow is used across most features, which keeps debugging straightforward.

## 9. Short Summary

In simple terms, this project solves a real society management problem:

- admins control billing operations
- residents get visibility and payment convenience
- the backend ensures billing and payment rules stay correct
- the database keeps both current state and historical context

That combination is what gives the project practical value beyond a basic dashboard application.
