from django.db.models import Q


def filter_sessions(queryset, params):
    for key, field in (("section", "section_id"), ("term", "section__term_id"),
                       ("academic_year", "section__term__academic_year_id"), ("faculty", "recorded_by_id")):
        if params.get(key):
            queryset = queryset.filter(**{field: params[key]})
    if params.get("date"):
        queryset = queryset.filter(held_on=params["date"])
    if params.get("from"):
        queryset = queryset.filter(held_on__gte=params["from"])
    if params.get("to"):
        queryset = queryset.filter(held_on__lte=params["to"])
    search = params.get("search")
    if search:
        queryset = queryset.filter(Q(topic__icontains=search) | Q(section__course__code__icontains=search)
                                   | Q(section__course__title__icontains=search)
                                   | Q(section__section_code__icontains=search))
    return queryset
