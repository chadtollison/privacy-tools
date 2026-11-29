"""The benchmark scorer must not reward unsafe redaction.

    cd training && python -m pytest test_compare.py
"""
import compare

TEXT = "Email maria.lopez@lopezdesign.co or call 312-555-0147 today."
GOLD = [(6, 31, "EMAIL"), (40, 52, "PHONE")]
ROWS = [(TEXT, GOLD)]


def run(fn):
    return compare.score(lambda t, lang="en": fn(t), ROWS)


def test_one_character_per_item_is_not_safe():
    r = run(lambda t: [(s, s + 1, ty) for s, _, ty in GOLD])
    assert r["touch_f1"] == 1.0          # the lenient score is fooled...
    assert r["fully_hidden"] == 0.0      # ...the strict one is not
    assert r["strict_f1"] == 0.0


def test_redacting_everything_is_not_precise():
    r = run(lambda t: [(0, len(t), "X")])
    assert r["fully_hidden"] == 1.0
    assert r["char_precision"] < 0.75
    assert r["strict_f1"] < 0.85


def test_perfect_redaction_scores_one():
    r = run(lambda t: list(GOLD))
    assert r["fully_hidden"] == r["char_precision"] == r["strict_f1"] == 1.0


def test_half_an_item_is_not_hidden():
    r = run(lambda t: [(6, 18, "EMAIL"), (40, 52, "PHONE")])
    assert r["fully_hidden"] == 0.5
    assert r["by_type"]["EMAIL"]["fully_hidden"] == 0.0


def test_nothing_found():
    r = run(lambda t: [])
    assert r["fully_hidden"] == r["strict_f1"] == r["caught"] == 0.0


def test_one_character_left_is_not_fully_hidden():
    # The review case: alice@example.org with 16 of its 17 characters covered.
    text = "Mail alice@example.org now"
    gold = [(5, 22, "EMAIL")]
    r = compare.score(lambda t, lang="en": [(5, 21, "EMAIL")], [(text, gold)])
    assert r["covered_90"] == 1.0          # the old 90% measure lets it through...
    assert r["fully_hidden"] == 0.0        # ...the headline doesn't
    assert r["strict_f1"] == 0.0
    assert r["exposed_chars"] == 1
    assert r["by_type"]["EMAIL"] == {"items": 1, "caught": 1.0, "fully_hidden": 0.0, "covered_90": 1.0,
                                     "missed": 1, "exposed_chars": 1}
    r = compare.score(lambda t, lang="en": [(5, 22, "EMAIL")], [(text, gold)])
    assert r["fully_hidden"] == r["covered_90"] == 1.0 and r["exposed_chars"] == 0


def test_spaces_between_found_words_are_not_exposed():
    text = "Ask Eleanor Whitcombe today"
    gold = [(4, 21, "PERSON")]
    r = compare.score(lambda t, lang="en": [(4, 11, "PERSON"), (12, 21, "PERSON")], [(text, gold)])
    assert r["fully_hidden"] == 1.0 and r["exposed_chars"] == 0
    r = compare.score(lambda t, lang="en": [(4, 11, "PERSON")], [(text, gold)])
    assert r["fully_hidden"] == 0.0 and r["exposed_chars"] == 9


def test_gold_span_past_the_end_of_the_text():
    text = "Card 4111"
    r = compare.score(lambda t, lang="en": [(5, 9, "CARD")], [(text, [(5, 12, "CARD")])])
    assert r["fully_hidden"] == 1.0 and r["exposed_chars"] == 0
