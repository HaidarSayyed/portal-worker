CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT,
    gstin TEXT,
    account_type TEXT DEFAULT 'prepaid' CHECK (account_type IN ('credit', 'prepaid')),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Client-facing only. UNIQUE creates the house_awb lookup index.
CREATE TABLE IF NOT EXISTS shipments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    house_awb TEXT UNIQUE NOT NULL,
    client_id INTEGER REFERENCES clients(id),
    origin_pin TEXT NOT NULL,
    dest_pin TEXT NOT NULL,
    weight_kg REAL NOT NULL,
    selling_price REAL NOT NULL,
    branded_status TEXT DEFAULT 'Booked at Origin',
    approved_pod_key TEXT, -- House AWB of the approved POD
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Internal only. UNIQUE indexes shipment_id and permits at most one mapping.
CREATE TABLE IF NOT EXISTS vendor_legs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shipment_id INTEGER UNIQUE NOT NULL REFERENCES shipments(id),
    vendor_name TEXT NOT NULL,
    vendor_awb TEXT NOT NULL,
    buying_cost REAL NOT NULL,
    raw_status TEXT,
    raw_pod_key TEXT, -- Internal reference only
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tracking_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shipment_id INTEGER NOT NULL REFERENCES shipments(id),
    raw_event TEXT, -- Internal only
    branded_event TEXT NOT NULL,
    city TEXT,
    event_time TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_tracking_events_shipment_id
    ON tracking_events(shipment_id);

-- Use this projection for client tracking, scoped to the authenticated client's shipments.
CREATE VIEW IF NOT EXISTS client_tracking_events AS
SELECT id, shipment_id, branded_event, city, event_time
FROM tracking_events;

CREATE TABLE IF NOT EXISTS pods (
    house_awb TEXT PRIMARY KEY,
    image_data BLOB NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_shipments_client_date_awb
    ON shipments(client_id, created_at DESC, house_awb DESC);
