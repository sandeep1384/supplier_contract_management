"""Load synthetic demo data (NFR-02: no real Northstar data). Safe to run repeatedly.

    python -m app.seed

Creates users for every role, an ERP supplier mirror, 56 contracts across five divisions
(auto-renewing, near-expiry, high-tier, one confidential, one duplicate-supplier pair) and the
"IT Support Services" contract used to replay the October incident (end 31 Oct, 60-day notice).
"""

import random
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.domain.renewal_rules import RenewalRules
from app.models import Contract, ContractStatus, Role, Supplier, Tier, User
from app.services import app_settings, audit, renewal_engine
from app.services.notifications import OutboxNotifier

START_DATE = date(2026, 5, 1)  # simulated business date for the demo
DOMAIN = "northstar.example"

# (name, role, division, manager name)
USERS = [
    ("Priya Shah", Role.procurement, "Procurement", None),
    ("Tom Okafor", Role.procurement, "Procurement", None),
    ("Helen Carter", Role.leadership, None, None),
    ("Grace Liu", Role.manager, "IT", None),
    ("Daniel Reyes", Role.manager, "Operations", None),
    ("Fatima Noor", Role.manager, "Finance", None),
    ("Olivia Brooks", Role.manager, "HR", None),
    ("Marcus Bell", Role.manager, "Facilities", None),
    ("Ravi Menon", Role.owner, "IT", "Grace Liu"),
    ("Sara Kim", Role.owner, "IT", "Grace Liu"),
    ("Leo Martins", Role.owner, "Operations", "Daniel Reyes"),
    ("Nina Patel", Role.owner, "Finance", "Fatima Noor"),
    ("Owen Hughes", Role.owner, "HR", "Olivia Brooks"),
    ("Ana Silva", Role.owner, "Facilities", "Marcus Bell"),
]
DELEGATES = {"Ravi Menon": "Sara Kim", "Sara Kim": "Ravi Menon"}

SUPPLIERS = [
    "Corelink Support Services Ltd", "Brightwave Networks", "Northgate Cloud Hosting", "Quantix Software",
    "Apex Facilities Maintenance", "Bluestone Logistics", "Clearpath Payroll Services", "Evergreen Cleaning Co",
    "Harbor Security Group", "Ironclad Data Backup", "Juniper Office Supplies", "Keystone Legal Advisory",
    "Lumen Print & Mail", "Meridian Fleet Services", "Nimbus Telecom", "Orbit Travel Management",
    "Pinnacle Recruitment", "Quarry Waste Solutions", "Riverside Catering", "Summit Audit Partners",
    "Tidal Energy Supply", "Unity Health Benefits", "Vector Cyber Defence", "Willow Training Academy",
    "Corelink Support Services Limited",  # near-duplicate supplier name, for the duplicate check
]  # fmt: skip

TITLES = {
    "IT": ["Network Managed Service", "Cloud Hosting", "Software Licences", "Data Backup Service",
           "Cyber Monitoring", "Telecoms", "Laptop Leasing", "Service Desk Tooling"],
    "Operations": ["Logistics Services", "Fleet Management", "Equipment Maintenance", "Waste Collection",
                   "Print and Mail", "Energy Supply"],
    "Finance": ["External Audit", "Payroll Bureau", "Expense Management Platform", "Treasury Data Feed"],
    "HR": ["Recruitment Services", "Training Provider", "Health Benefits", "Employee Assistance Programme"],
    "Facilities": ["Cleaning Services", "Security Guarding", "Catering", "Building Maintenance", "Office Supplies"],
}  # fmt: skip


def email_for(name: str) -> str:
    return f"{name.lower().replace(' ', '.')}@{DOMAIN}"


def seed(db: Session) -> bool:
    if db.scalar(select(User.id).limit(1)) is not None:
        return False

    users: dict[str, User] = {}
    for name, role, division, _ in USERS:
        users[name] = User(name=name, email=email_for(name), role=role, division=division)
        db.add(users[name])
    db.flush()
    for name, _, _, manager in USERS:
        if manager:
            users[name].manager_id = users[manager].id
    for name, delegate in DELEGATES.items():
        users[name].delegate_id = users[delegate].id

    suppliers = [Supplier(erp_supplier_id=f"SUP-{10001 + i}", name=n) for i, n in enumerate(SUPPLIERS)]
    db.add_all(suppliers)
    db.flush()

    app_settings.set_business_date(db, START_DATE)
    app_settings.set_rules(db, RenewalRules())

    owners_by_division: dict[str, list[User]] = {}
    for u in users.values():
        if u.role == Role.owner and u.division:
            owners_by_division.setdefault(u.division, []).append(u)

    contracts = [
        # The October incident replay: end 31 Oct, 60 days' notice (deadline 1 Sep), auto-renew, high value.
        Contract(contract_ref="NS-IT-0001", title="IT Support Services", supplier=suppliers[0],
                 owner=users["Ravi Menon"], division="IT", start_date=date(2023, 11, 1), end_date=date(2026, 10, 31),
                 notice_days=60, auto_renew=True, value=Decimal("480000.00"), tier=Tier.high, review_lead_days=150),
        # Duplicate-supplier pair: the same maintenance supplier contracted by IT and by Operations.
        Contract(contract_ref="NS-IT-0002", title="Server Room Maintenance", supplier=suppliers[4],
                 owner=users["Sara Kim"], division="IT", start_date=date(2025, 1, 1), end_date=date(2026, 12, 31),
                 notice_days=30, auto_renew=True, value=Decimal("36000.00")),
        Contract(contract_ref="NS-OPS-0001", title="Plant Equipment Maintenance", supplier=suppliers[4],
                 owner=users["Leo Martins"], division="Operations", start_date=date(2024, 7, 1),
                 end_date=date(2026, 6, 30), notice_days=60, auto_renew=True, value=Decimal("92000.00")),
        # Confidential contract: visible only to Procurement, the owner, their manager and delegate.
        Contract(contract_ref="NS-HR-0001", title="Employee Assistance Programme (confidential)",
                 supplier=suppliers[21], owner=users["Owen Hughes"], division="HR", start_date=date(2024, 4, 1),
                 end_date=date(2026, 7, 31), notice_days=90, auto_renew=True, value=Decimal("150000.00"),
                 confidential=True),
    ]  # fmt: skip

    rng = random.Random(42)
    counters = {"IT": 2, "Operations": 1, "HR": 1}
    divisions = list(TITLES)
    for i in range(52):
        division = divisions[i % len(divisions)]
        counters[division] = counters.get(division, 0) + 1
        end = START_DATE + timedelta(days=rng.randint(-20, 420))
        value = Decimal(rng.choice([8, 15, 24, 40, 65, 90, 120, 180, 260, 350, 600])) * 1000
        high = value >= 250_000
        prefix = {"Operations": "OPS", "Facilities": "FAC", "Finance": "FIN"}.get(division, division.upper())
        contracts.append(
            Contract(
                contract_ref=f"NS-{prefix}-{counters[division]:04d}",
                title=rng.choice(TITLES[division]),
                supplier=rng.choice(suppliers[1:24]),
                owner=rng.choice(owners_by_division[division]),
                division=division,
                start_date=end - timedelta(days=rng.choice([365, 730, 1095])),
                end_date=end,
                notice_days=rng.choice([0, 30, 30, 60, 60, 90]),
                auto_renew=rng.random() < 0.6,
                value=value,
                tier=Tier.high if high else Tier.standard,
                review_lead_days=rng.choice([120, 150, 180]) if high else None,
                confidential=False,
                status=ContractStatus.active,
            )
        )

    db.add_all(contracts)
    db.flush()
    for c in contracts:
        audit.record(db, "contract.created", business_date=START_DATE, contract_id=c.id,
                     details={"contract_ref": c.contract_ref, "source": "seed"})  # fmt: skip

    renewal_engine.run_daily(db, START_DATE, OutboxNotifier(db))
    db.commit()
    return True


def main() -> None:
    with SessionLocal() as db:
        created = seed(db)
    print("Seeded synthetic demo data." if created else "Demo data already present; nothing to do.")


if __name__ == "__main__":
    main()
