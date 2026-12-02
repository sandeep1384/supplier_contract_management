"""Access policy: who can view, edit or decide each contract (ACC-01, ACC-02).

Visibility is one SQL clause, used for lists, the dashboard and single-contract reads,
so the rule exists in exactly one place.

  * Procurement: every contract, including confidential ones.
  * Anyone: contracts they own, contracts of their direct reports, and contracts of an
    out-of-office colleague who named them as delegate.
  * Non-confidential only: managers see their own division; leadership sees all divisions.
"""

from sqlalchemy import ColumnElement, and_, false, or_, select, true

from app.models import Contract, Role, User


def visibility_clause(user: User) -> ColumnElement[bool]:
    if user.role == Role.procurement:
        return true()

    reports = select(User.id).where(User.manager_id == user.id)
    delegators = select(User.id).where(User.delegate_id == user.id, User.out_of_office.is_(True))
    related = or_(
        Contract.owner_id == user.id,
        Contract.owner_id.in_(reports),
        Contract.owner_id.in_(delegators),
    )

    if user.role == Role.leadership:
        broad: ColumnElement[bool] = true()
    elif user.role == Role.manager and user.division:
        broad = Contract.division == user.division
    else:
        broad = false()

    return or_(related, and_(Contract.confidential.is_(False), broad))


def can_edit(user: User) -> bool:
    return user.role == Role.procurement


def acts_as_delegate(user: User, contract: Contract) -> bool:
    owner = contract.owner
    return owner.out_of_office and owner.delegate_id == user.id and owner.id != user.id


def can_decide(user: User, contract: Contract) -> bool:
    """Owner, the owner's active delegate, the owner's manager, or Procurement."""
    return (
        user.role == Role.procurement
        or contract.owner_id == user.id
        or contract.owner.manager_id == user.id
        or acts_as_delegate(user, contract)
    )
