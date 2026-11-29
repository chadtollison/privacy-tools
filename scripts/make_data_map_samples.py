"""Write the fictional sample files for the data map (data-map/samples/).

    pip install duckdb && python scripts/make_data_map_samples.py

Everyone in them is made up: names from a list, emails on example.com/.org/.net,
phone numbers in the 555-01xx range reserved for fiction, public test card numbers,
IP addresses from the documentation ranges and random SSN-shaped numbers. Seeded,
so the files only change when this script does.
"""
import csv
import random
import sqlite3
from datetime import date, timedelta
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "data-map" / "samples"
rng = random.Random(20261129)

FIRST = ["Maria", "James", "Aisha", "Tomás", "Wei", "Priya", "Daniel", "Sofia", "Kwame", "Elena", "Noah", "Hana", "Lucas",
         "Fatima", "Oliver", "Mei", "Diego", "Amara", "Ethan", "Zara", "Mateo", "Ingrid", "Ravi", "Chloe", "Samuel", "Leila"]
LAST = ["Lopez", "Okafor", "Chen", "Novak", "Patel", "Brennan", "Haddad", "Kowalski", "Mensah", "Ivanova", "Garcia", "Sato",
        "Fischer", "Rahman", "Murphy", "Lindqvist", "Moreau", "Silva", "Nakamura", "Osei", "Berg", "Duarte", "Kaur", "Walsh"]
STREETS = ["Maple Ave", "Cedar St", "Harbor Rd", "Juniper Ln", "Lakeview Dr", "Birch Ct", "Orchard Way", "Highland Blvd"]
ZIPS = [("02138", "Cambridge", "617"), ("02139", "Cambridge", "617"), ("02141", "Cambridge", "617"), ("10001", "New York", "212"),
        ("10002", "New York", "212"), ("10003", "New York", "212"), ("60601", "Chicago", "312"), ("60602", "Chicago", "312"),
        ("94103", "San Francisco", "415"), ("94107", "San Francisco", "415"), ("94110", "San Francisco", "415")]
CARDS = ["4111 1111 1111 1111", "5500 0000 0000 0004", "3782 822463 10005", "6011 1111 1111 1117", "4012 8888 8888 1881",
         "5105 1051 0510 5100"]
PLANS = ["free", "basic", "pro", "team"]
DOMAINS = ["example.com", "example.org", "example.net"]


def ssn():
    while True:
        a, g, s = rng.randint(1, 665), rng.randint(1, 99), rng.randint(1, 9999)
        if a != 666:
            return f"{a:03d}-{g:02d}-{s:04d}"


def day(start, end):
    return start + timedelta(days=rng.randint(0, (end - start).days))


def customers(n=400):
    rows = []
    for i in range(n):
        first, last = rng.choice(FIRST), rng.choice(LAST)
        z, city, area = rng.choice(ZIPS)
        phone = f"({area}) 555-01{rng.randint(0, 99):02d}"
        email = f"{first.lower().replace('á', 'a')}.{last.lower()}{rng.randint(1, 99)}@{rng.choice(DOMAINS)}"
        notes = rng.choice([
            "", "", "", "Prefers email.", "Asked to close the account.", f"Called from {phone} about a refund.",
            f"Card ending {rng.choice(CARDS)[-4:]} declined twice.", f"Wants receipts sent to {email}.",
            f"Spoke with {first} about the {rng.choice(PLANS)} plan.", "VIP, handle with care.",
        ])
        rows.append({
            "customer_id": f"C-{1001 + i}", "full_name": f"{first} {last}", "email": email, "phone": phone,
            "ssn": ssn(), "date_of_birth": day(date(1950, 1, 1), date(2004, 12, 31)).isoformat(),
            "gender": rng.choice(["F", "M", "F", "M", "X"]), "zip": z, "city": city,
            "signup_date": day(date(2021, 1, 1), date(2026, 10, 31)).isoformat(), "plan": rng.choice(PLANS),
            "lifetime_value": f"{rng.uniform(0, 4000):.2f}", "notes": notes,
        })
    return rows


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    cust = customers()
    with open(OUT / "customers.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(cust[0]))
        w.writeheader()
        w.writerows(cust)

    import duckdb
    orders = []
    for i in range(900):
        c = rng.choice(cust)
        orders.append((f"O-{50001 + i}", c["customer_id"], day(date(2024, 1, 1), date(2026, 11, 1)).isoformat(),
                       round(rng.uniform(5, 900), 2), rng.choice(CARDS), f"{rng.randint(10, 9999)} {rng.choice(STREETS)}, {c['city']} {c['zip']}",
                       f"{rng.choice(['192.0.2', '198.51.100', '203.0.113'])}.{rng.randint(1, 254)}", rng.choice(["paid", "shipped", "refunded", "paid"])))
    con = duckdb.connect()
    con.execute("CREATE TABLE orders (order_id VARCHAR, customer_id VARCHAR, order_date DATE, amount DECIMAL(10,2), "
                "card_number VARCHAR, ship_address VARCHAR, ip_address VARCHAR, status VARCHAR)")
    con.executemany("INSERT INTO orders VALUES (?, ?, ?, ?, ?, ?, ?, ?)", orders)
    target = OUT / "orders.parquet"
    target.unlink(missing_ok=True)
    con.execute(f"COPY orders TO '{target.as_posix()}' (FORMAT parquet)")

    db = OUT / "clinic.sqlite"
    db.unlink(missing_ok=True)
    s = sqlite3.connect(db)
    s.execute("CREATE TABLE patients (patient_id INTEGER PRIMARY KEY, mrn TEXT, first_name TEXT, last_name TEXT, birth_date TEXT, "
              "sex TEXT, zip TEXT, insurance_member_id TEXT)")
    s.execute("CREATE TABLE visits (visit_id INTEGER PRIMARY KEY, patient_id INTEGER REFERENCES patients, visit_date TEXT, "
              "diagnosis TEXT, provider_npi TEXT, notes TEXT)")
    patients = []
    for i in range(60):
        first, last = rng.choice(FIRST), rng.choice(LAST)
        z = rng.choice(ZIPS)[0]
        patients.append((i + 1, f"MRN-{rng.randint(100000, 999999)}", first, last,
                         day(date(1940, 1, 1), date(2015, 12, 31)).strftime("%m/%d/%Y"), rng.choice(["F", "M"]), z,
                         f"W{rng.randint(100000000, 999999999)}"))
    s.executemany("INSERT INTO patients VALUES (?, ?, ?, ?, ?, ?, ?, ?)", patients)
    dx = ["Type 2 diabetes", "Hypertension", "Asthma", "Migraine", "Seasonal allergies", "Anxiety disorder", "Sprained ankle"]
    # NPIs with a valid check digit (Luhn over 80840 + the first 9 digits)
    def npi():
        base = f"1{rng.randint(10000000, 99999999)}"
        digits = [int(x) for x in "80840" + base]
        total = 0
        for i, d in enumerate(reversed(digits)):
            d = d * 2 if i % 2 == 0 else d
            total += d - 9 if d > 9 else d
        return base + str((10 - total % 10) % 10)
    providers = [npi() for _ in range(5)]
    visits = []
    for i in range(150):
        p = rng.choice(patients)
        visits.append((i + 1, p[0], day(date(2025, 1, 1), date(2026, 11, 1)).isoformat(), rng.choice(dx), rng.choice(providers),
                       rng.choice(["", "Follow up in 3 months.", f"{p[2]} {p[3]} reports improvement.",
                                   f"Call back at (617) 555-01{rng.randint(0, 99):02d}.", "Refilled prescription."])))
    s.executemany("INSERT INTO visits VALUES (?, ?, ?, ?, ?, ?)", visits)
    s.commit()
    s.close()
    for f in sorted(OUT.iterdir()):
        print(f.name, f.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
