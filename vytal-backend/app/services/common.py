from math import ceil

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession


async def paginate(db: AsyncSession, base_query, page: int = 1, page_size: int = 20):
    count_query = select(func.count()).select_from(base_query.subquery())
    total = (await db.execute(count_query)).scalar_one() or 0
    result = await db.execute(base_query.offset((page - 1) * page_size).limit(page_size))
    items = result.scalars().all()
    total_pages = ceil(total / page_size) if total > 0 else 1
    return {
        "data": items,
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total": total,
            "total_pages": total_pages,
            "has_next": page < total_pages,
            "has_prev": page > 1,
        },
    }
