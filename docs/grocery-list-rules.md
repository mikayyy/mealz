# Grocery list rules

**Status:** proposed (not yet released)
**Last reviewed:** 2026-12-06
**Supersedes:** the salt/pepper and catalog sections of `docs/sundries-section-plan.md`

## Principle

The household's shopping habits drive the grocery list, not the recipe
engine's wording. Recipes keep the exact ingredient the engine wrote. The
grocery list shows the one product the household would actually pick up.

Mealz is a dinner planner. Pantry staples are bought on a different tempo from
dinner ingredients, so they live in Sundries instead of the main list.

## Three tiers

| Tier | What goes here | On the grocery list |
| --- | --- | --- |
| Recipe only | Water in any form (cold, boiling, pasta water), ice, and salt and pepper in any form ("salt and pepper to taste", "pinch of salt", "kosher salt and freshly ground black pepper") | Never. A household member can still add one by hand. |
| Sundries | Rice, couscous, cooking oils, cooking spray, butter, common spices and dried herbs, sugar, flour, baking soda, baking powder, vanilla, honey, cornstarch | Collapsed section, tap "buy" when needed |
| Ordinary | Everything else | Normal checkable rows |

Water chestnuts, coconut water, bell and other fresh peppers, and seasoned
salts such as garlic salt are not recipe-only.

## Variant merging

`shoppingName()` in `shopping-logic.js` drops wording the engine picks
arbitrarily, so variants across the week merge into one row:

- Fat and sodium variants: reduced-fat, light, full-fat, low-sodium, no-salt-added
- Sizes: large, medium, small, extra-large, jumbo
- Preparation state: cooked, leftover, day-old
- Olive oil grade: extra-virgin
- Salted and unsalted butter
- "dried" and "ground" in front of a known spice or herb (but not ground turkey or dried cranberries)
- "juice of 1 lemon", "zest of a lime", "pinch of", "to taste"

Unitless counts ("2 large eggs") fold into whole counts ("3 eggs") as 5 eggs.

## Store packages

Some items roll up into the package the household buys, combining recipe
volumes and package units:

| Item | Shown as | Package size |
| --- | --- | --- |
| Coconut milk (any fat level) | full-fat coconut milk, cans | 13.5 fl oz |
| Chicken broth, vegetable broth | cartons | 32 fl oz |

Add to `PURCHASE_UNITS` to extend.

## Existing saved weeks

Rows already saved for water, ice, salt, or pepper are hidden on screen
without a rebuild. Manual rows always show. Other renamed rows (for example
"extra-virgin olive oil") pick up their merged name the next time the week is
rebuilt.

## Planned next step

After draft PR #22 lands, give every recipe request in a week the same
"how we shop" guide so recipes agree on ingredient forms from the start. The
merge rules here stay as the safety net.
