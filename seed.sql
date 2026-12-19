-- Local fixtures. Resolve relationships by sample identifiers, not numeric IDs.
INSERT INTO clients (name, phone)
SELECT 'Demo Textiles', '0000000000'
WHERE NOT EXISTS (SELECT 1 FROM clients WHERE name = 'Demo Textiles');

INSERT INTO shipments (house_awb, client_id, origin_pin, dest_pin, weight_kg, selling_price, branded_status)
SELECT 'DEMO001', id, '400001', '110001', 2.5, 450, 'In Transit'
FROM clients WHERE name = 'Demo Textiles'
ON CONFLICT(house_awb) DO NOTHING;

INSERT INTO shipments (house_awb, client_id, origin_pin, dest_pin, weight_kg, selling_price)
SELECT 'DEMO002', id, '560001', '600001', 1.2, 250
FROM clients WHERE name = 'Demo Textiles'
ON CONFLICT(house_awb) DO NOTHING;

INSERT INTO vendor_legs (shipment_id, vendor_name, vendor_awb, buying_cost, raw_status)
SELECT id, 'Sample Freight', 'VND-001', 310, 'HUB_DEPARTED'
FROM shipments WHERE house_awb = 'DEMO001'
ON CONFLICT(shipment_id) DO NOTHING;

WITH samples(awb, raw, branded, city, ts) AS (
    VALUES
    ('DEMO001', 'PICKUP_SCAN', 'Booked at Origin', 'Mumbai', '2026-01-10 08:00:00'),
    ('DEMO001', 'HUB_DEPARTED', 'In Transit', 'Mumbai', '2026-01-10 12:30:00'),
    ('DEMO002', NULL, 'Booked at Origin', 'Bengaluru', '2026-01-10 09:15:00')
)
INSERT INTO tracking_events (shipment_id, raw_event, branded_event, city, event_time)
SELECT s.id, e.raw, e.branded, e.city, e.ts
FROM samples e JOIN shipments s ON s.house_awb = e.awb
WHERE NOT EXISTS (
    SELECT 1 FROM tracking_events t WHERE t.shipment_id = s.id AND t.event_time = e.ts
);
