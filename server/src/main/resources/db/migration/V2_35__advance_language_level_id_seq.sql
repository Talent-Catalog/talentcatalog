-- LanguageLevel ids have come from language_id_seq, so language_level_id_seq was never advanced
-- past them. Advance it past the existing ids (never backwards) before LanguageLevel switches to
-- it, so new language levels don't get duplicate ids - TC-1597.
SELECT setval(
    'public.language_level_id_seq',
    GREATEST(
        (SELECT COALESCE(MAX(id), 1) FROM public.language_level),
        (SELECT last_value FROM public.language_level_id_seq)
    )
);
