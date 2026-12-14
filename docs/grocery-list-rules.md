# Grocery list rules

**Status:** released in v0.23.1 (2026-12-08)
**Last reviewed:** 2026-12-08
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
| Sundries | Rice, couscous, cooking oils (including sesame), cooking spray, butter, common spices and dried herbs, taco seasoning, curry powder, sugar, flour, baking soda, baking powder, vanilla, honey, maple syrup, cornstarch, soy sauce, rice vinegar | Collapsed "staples this week" section at the bottom; "+ add" moves one into its aisle with a staple tag |
| Ordinary | Everything else | Normal checkable rows |

Water chestnuts, coconut water, bell and other fresh peppers, and seasoned
salts such as garlic salt are not recipe-only.

## Reading the product name

`productPhrase()` in `shopping-logic.js` picks the product out of a recipe line:

- A comma ends the name unless everything before it is a modifier, so
  "Boneless, skinless chicken thighs" stays chicken thighs.
- Preparation notes are dropped ("peeled and deveined", "for serving").
- "X or Y" picks the first option, never water. A lone adjective borrows the
  last option's noun: "white or brown rice" is white rice, "Mexican-blend or
  cheddar cheese" is Mexican-blend cheese. The recipe's first choice follows
  its cuisine, which is the household's rule for cheese. Soy sauce wins over
  tamari.

## Variant merging

`shoppingName()` drops wording the engine picks arbitrarily, so variants
across the week merge into one row:

- Fat and sodium variants: reduced-fat, light, full-fat, low-sodium, no-salt-added
- Sizes: large, medium, small, extra-large, jumbo
- State: cooked, leftover, canned, frozen, raw, dry, shelled
- Other wording: extra-virgin, lean, mild, plain, seedless, gluten-free
- Salted and unsalted butter
- "dried" and "ground" in front of a known spice or herb (but not ground turkey or dried cranberries)
- "juice of 1 lemon", "zest of a lime", "pinch of", "to taste"
- Synonyms: feta cheese is feta, scallions are green onions, tamari is soy sauce, sweet paprika is paprika

Units that repeat the item ("4 scallions", "6 tortillas", "2 eggs") and
missing units become whole counts. Whole counts round up: nobody buys half an
onion. Lemon and lime juice fold into whole fruit (3 tbsp per lemon, 2 per lime).
Cooked rice is converted to dry (a third of the cooked volume).

## Store packages

These items roll up into the package the household buys, whatever unit or
can wording the recipe used:

| Item | Package |
| --- | --- |
| Coconut milk (any fat level) | 13.5 oz can, shown as full-fat |
| Chicken broth, vegetable broth | 32 oz carton |
| Diced, fire-roasted, or other canned tomatoes | 14.5 oz can |
| Crushed tomatoes | 28 oz can |
| Black, cannellini, great northern, kidney, pinto beans, chickpeas | 15 oz can |
| Baby spinach | 5 oz bag |
| Parsley, cilantro, dill, mint, basil | bunch (about 1 cup) |
| Green onions | bunch of 8 |
| Green or red cabbage | head (about 8 cups) |
| Romaine lettuce | head |
| Ginger | piece (about 3 inches) |

When every recipe used the same non-standard can size, that size is kept
(four 28 oz cans stay 28 oz cans). Plain "diced tomatoes" counts as canned
only when the recipe measures it by can, ounces or cups, or files it under
Pantry. Add entries to `PACKAGES` to extend.

## Existing saved weeks

Rows already saved for water, ice, salt, or pepper are hidden on screen
without a rebuild. Manual rows always show. Other renamed rows (for example
"extra-virgin olive oil") pick up their merged name the next time the week is
rebuilt.

## Recipes start out shopping-friendly (v0.24.0)

Every recipe request in a week, and every swap, carries the same "how we
shop" guide from `api/_lib/shopping-guide.ts`: one store product per
ingredient, no "or" choices, the package sizes in the table above, soy sauce
over tamari, whole-count produce, no water or ice, and the always-at-home
staples. Each recipe also gets the week's other dinners, so recipes written in
parallel use the same names and finish open packages. The merge rules here
stay as the safety net. When you change `PACKAGES`, change the guide too. See
the [roadmap](roadmap.md).

## Grocery screen

- Tap a row to check it off. Rows carry no edit or delete links.
- "edit list" switches the screen into edit mode: tapping a row opens its
  form, and delete lives inside the form.
- Deleting hides the row and shows an Undo toast for 5 seconds. The delete is
  only sent when the toast closes, when another delete replaces it, or when
  the person leaves the grocery screen, so Undo needs no server restore.
- Staples used this week sit in a collapsed "staples this week" section at
  the bottom. "+ add" sets `needed_this_week` and the staple joins its normal
  aisle with a small "staple" tag. Deleting an added staple sends it back to
  the section (with Undo) instead of deleting the row.
- A staple typed in by hand (for example butter) goes straight onto the list.

