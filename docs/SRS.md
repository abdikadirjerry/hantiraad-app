# HantiRaad

## Software Requirements Specification (SRS)

**Version:** 0.2
**Project Type:** Real Estate Marketplace  
**Target Market:** Hargeisa, Somaliland  
**Currency:** USD  
**Languages:** Somali and English  
**Status:** Maintained requirements baseline. Implemented current scope and verification evidence are recorded in [CURRENT_RELEASE_SCOPE.md](CURRENT_RELEASE_SCOPE.md); this document does not imply that future enhancements are implemented.

---

## 1. Introduction

### 1.1 Purpose

HantiRaad is a web-based real estate marketplace designed to connect property owners, real estate agents, and people interested in renting or purchasing properties.

The platform will initially focus on Hargeisa, Somaliland.

### 1.2 Problem Statement

Finding houses, apartments, and land for rent or sale in Hargeisa can be difficult because property information is often scattered across social media, agents, and personal networks.

Customers may struggle to:

- Find available properties in one place.
- Compare prices and property details.
- Identify the location of a property.
- Contact the appropriate seller or agent.
- Determine whether a listing is still available.

HantiRaad aims to make property discovery easier through a centralized online platform.

### 1.3 Project Objectives

- Centralize property listings.
- Help customers discover properties efficiently.
- Allow owners and agents to publish property listings.
- Introduce an admin approval process.
- Improve communication between customers and sellers.
- Provide property search and filtering.

---

## 2. System Users and Roles

### 2.1 Guest

- Browse approved property listings.
- Search and filter properties.
- View property details and images.
- Contact sellers through available public contact information.

### 2.2 Registered Customer

- Perform all guest activities.
- Submit property inquiries.
- Save properties to favorites.
- Manage personal account information.

### 2.3 Seller / Real Estate Agent

- Register and log in.
- Create property listings.
- Upload multiple property images.
- Edit and delete their own listings.
- View listing approval status.
- View inquiries received for their properties.

### 2.4 Administrator

- Access the admin dashboard.
- Review submitted property listings.
- Approve or reject listings.
- Edit or remove inappropriate listings.
- View and manage registered users.
- Activate or deactivate user accounts.
- View basic platform statistics.

### 2.5 Agency account roles

Agent users may act in personal Agent accounts or in Agency accounts through explicit account membership. Agency Owner and Agency Admin capabilities are distinct from a user's global application role. Agency Members must not access agency financial transactions or revenue. The current release does not add or expand Agency/Agent finance APIs or UI.

### 2.6 Global Admin Manual Finance

Manual Finance is available only to a user with the global `admin` role. This permission is separate from Agency Owner/Admin membership and cannot be granted by agency membership.

---

## 3. Functional Requirements

### FR-01: Authentication

- Users shall be able to register and log in.
- Passwords shall be securely hashed.
- The system shall support role-based access.
- Users shall be able to log out.

### FR-02: Property Management

- Sellers shall be able to create property listings.
- Sellers shall be able to upload property images.
- Sellers shall be able to edit and delete their own listings.
- Each listing shall contain relevant property information.
- Sellers shall be able to optionally select a listing's coordinates on an interactive map when creating or editing it, by clicking the map or dragging its marker. They shall be able to clear the selected coordinates.
- If coordinates are supplied, latitude and longitude shall both be present and numeric. Latitude shall be between -90 and 90, and longitude shall be between -180 and 180. Both coordinates may be omitted.
- Coordinates are carried in the existing property create/edit requests and returned with property data; no dedicated map route is required. A property details page shows its map and Google Maps directions destination only for valid saved coordinates.

### FR-03: Property Categories

The system shall support:

- Houses
- Apartments
- Land

### FR-04: Property Purpose

The system shall support:

- Rent
- Sale

### FR-05: Property Search and Filtering

Customers shall be able to filter properties by:

- Category
- Purpose
- Neighborhood
- Minimum price
- Maximum price

### FR-06: Property Details

Each property details page shall display:

- Title
- Description
- Price
- Category and purpose
- Location
- An interactive map when the listing has valid saved coordinates
- A Google Maps Directions link using the saved coordinates as its destination when coordinates are available
- Images
- Relevant property specifications
- Seller contact information

### FR-07: Listing Approval

- Newly submitted listings shall have a pending status.
- Pending listings shall not appear in public search results.
- Administrators shall approve or reject submitted listings.
- Only approved and available listings shall be publicly displayed.

### FR-08: Customer Inquiries

- Registered customers shall be able to submit inquiries.
- Sellers shall be able to view inquiries related to their properties.
- Customers shall be able to view their own inquiries.

### FR-09: Favorites

- Registered customers shall be able to save properties.
- Customers shall be able to remove saved properties.
- Customers shall be able to view their favorites.

### FR-10: Seller Contact

The platform shall support:

- Phone contact
- WhatsApp contact
- In-app inquiries

### FR-11: Property Availability

Listings shall have an availability status:

- Available
- Rented
- Sold

### FR-12: Global Admin Manual Finance

- Only a Global Admin shall be able to access the Manual Finance UI and API endpoints.
- The supported categories shall be Commission, Service Fee, and Subscription. Subscription is a category for one-time manually recorded payments; it is not a subscription plan or entitlement.
- A Global Admin shall record each payment as Pending. Only a Pending payment may transition to Verified or Rejected. Rejection shall require a reason.
- Every created payment and every successful review transition shall have one corresponding append-only audit event with actor and timestamp, written in the same database transaction.
- Only Verified payments shall contribute to Total Revenue and the independent category totals. Pending and Rejected totals shall remain status summaries rather than revenue.
- USD amounts shall be parsed into integer cents and represented in the database with BSON Decimal128. Exact aggregation and an atomic ledger ceiling shall be enforced in transactions.
- Idempotent retries with the same key and normalized payload shall replay the existing result without adding another payment or creation event. Reuse with a different normalized payload shall return a conflict.
- New Manual Finance records shall use dedicated collections and shall not migrate, overwrite, delete, or reinterpret historical financial records.
- Required indexes shall be explicitly provisioned and verified before Manual Finance writes are enabled. Automatic index creation shall remain disabled; writes shall fail closed if required index semantics are absent or mismatched.

---

## 4. Non-Functional Requirements

### NFR-01: Security

- Passwords must never be stored as plain text.
- Protected routes must require authentication.
- Users must only access resources they are authorized to use.
- Sellers must only modify their own listings.
- Secrets must be stored in environment variables.

### NFR-02: Performance

- Public property listings should load efficiently.
- Search and filtering should use appropriate database queries and indexes.
- Images should be optimized for web delivery.

### NFR-03: Usability

- The interface should be simple and intuitive.
- The application must be responsive on mobile, tablet, and desktop.

### NFR-04: Maintainability

- The application should use modular frontend and backend architecture.
- Code should be organized and documented.
- Git and GitHub shall be used for version control.

### NFR-05: Reliability

- The application should handle invalid input and unexpected errors safely.
- The system should provide useful error messages.

---

## 5. Business Rules

1. Only registered sellers and agents can submit property listings.
2. Every newly submitted property starts with `pending` moderation status.
3. Only administrators can approve or reject listings.
4. Sellers cannot approve their own listings.
5. Sellers can only edit or delete their own properties.
6. Only approved and available properties appear publicly.
7. A property can be approved but later marked as rented or sold.
8. All property prices shall be represented in USD for the MVP.
9. The MVP shall initially cover Hargeisa only.
10. Property categories are House, Apartment, and Land; listing types are Sale and Rent.
11. Newly submitted Agent properties start Pending. Only Approved and Available properties appear in public listing results.
12. Moderation status is Pending, Approved, or Rejected. Rejecting a property requires a reason; approving makes it Available.
13. Availability transitions are constrained by listing type: Sale listings may become Sold and Rent listings may become Rented; incompatible state changes are rejected by the backend.
14. Land bedroom and bathroom counts are normalized to zero. House and Apartment room requirements are validated on create and edit.
15. A property with historical transaction records cannot be deleted through the active property delete route.
16. A Global Admin may manually record Commission, Service Fee, or Subscription payments; the Subscription category does not create a plan, renewal, or entitlement.
17. Agency Owners/Admins retain the established agency-finance permission decision. Agency Members are denied agency financial transactions and revenue. This does not grant Global Admin Manual Finance access.

---

## 6. Property Information

A property listing should contain:

| Field               | Description                           |
| ------------------- | ------------------------------------- |
| Title               | Property title                        |
| Description         | Property description                  |
| Category            | House, apartment, or land             |
| Purpose             | Rent or sale                          |
| Price               | Property price                        |
| Currency            | USD                                   |
| City                | Hargeisa                              |
| Neighborhood        | Property neighborhood                 |
| Coordinates         | Optional latitude and longitude pair under `location.coordinates`; latitude -90 to 90 and longitude -180 to 180 |
| Bedrooms            | Number of bedrooms, where applicable  |
| Bathrooms           | Number of bathrooms, where applicable |
| Area                | Property size, where available        |
| Images              | Property photographs                  |
| Seller              | Listing owner or agent                |
| Moderation Status   | Pending, approved, rejected           |
| Availability Status | Available, rented, sold               |

---

## 7. MVP Scope

### Included in MVP

- User authentication
- Role-based authorization
- Property listing management
- Property image uploads
- Property search and filters
- Property details
- Optional property coordinates and an interactive map on eligible property details
- Admin approval
- Seller dashboard
- Admin dashboard
- Customer inquiries
- Favorites
- Somali and English interface
- Responsive design
- Global Admin Manual Finance as specified in FR-12

### Future Enhancements

- Advanced AI property recommendations
- Advanced map functionality and location-based property search
- Online payments
- Property verification services
- Mobile applications
- Advanced analytics
- Expansion to other cities

Manual entry of a Subscription-category payment is in current scope; subscription plans, recurring billing, automated subscription management/entitlements, and external payment integrations are not. Online payments in Future Enhancements means a possible future provider-backed feature and is not implemented by Manual Finance.

---

## 8. Technology Stack

| Layer             | Technology     |
| ----------------- | -------------- |
| Frontend          | React.js       |
| Styling           | Tailwind CSS   |
| Backend           | Node.js        |
| API Framework     | Express.js     |
| Database          | MongoDB Atlas  |
| ODM               | Mongoose       |
| Authentication    | JWT            |
| Password Security | bcrypt         |
| Image Storage     | Cloudinary     |
| Maps              | Leaflet, React Leaflet, OpenStreetMap standard raster tiles |
| Version Control   | Git and GitHub |

### AI Integration (Not implemented; proposed only)

The MVP may include an AI property description generator.

Sellers can enter factual property details and receive a suggested description in Somali or English. Sellers must review and edit the generated description before submitting it.

AI-generated content must not invent property features or verify property ownership.

---

## 9. Project Constraints

- Development deadline: Approximately one month.
- Initial target market: Hargeisa.
- The project must follow the MERN stack.
- The application must be suitable for a Telesom Academy graduation demonstration.
- Features must be prioritized to ensure the MVP is completed on time.

---

## 10. Future Expansion

HantiRaad may later expand into a larger real estate platform supporting additional cities, verified agents, property analytics, maps, advanced search, and mobile applications.
