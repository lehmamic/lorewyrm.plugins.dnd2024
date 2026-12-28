import copy
import unittest

import toolbox


def both(en, de):
    return {'en': en, 'de': de}


def entry(kind, name, text, data, rolls=(), slug='moss'):
    return {'id': f'dnd-2024:{kind}:{slug}', 'type': kind, 'name': name, 'description': text, 'data': data,
            'rolls': list(rolls)}


def save(stat, difficulty, success='none', slug='save'):
    return {'id': slug, 'type': 'save', 'stat': stat, 'difficulty': difficulty, 'onSuccess': success}


def damage(dice, kind):
    return {'id': kind, 'type': 'damage', 'dice': dice, 'damageType': kind}


PERCEPTION = entry('skill', both('Perception', 'Wahrnehmung'), both('', ''), {}, slug='perception')
CLEANSE = entry('spell', both('Clean Moss', 'Moos reinigen'), both('', ''), {}, slug='clean-moss')
POISON = entry(
    'item', both('Moss Ooze', 'Moosbrei'),
    both('*Contact Poison*\n\nMake a DC 11 Constitution saving throw. On a failed save, take 7 (2d6) Acid damage and '
         'have the Poisoned condition for 3 hours. On a success, take half as much damage only. A bath ends the '
         'Poisoned condition.',
         '*Kontaktgift*\n\nLege einen SG-11-Konstitutionsrettungswurf ab. Bei einem Misserfolg erleidest du '
         '7 (2W6) Säureschaden und bist drei Stunden lang vergiftet, anderenfalls die Hälfte.'),
    {'cost': {'amount': 1500, 'currency': 'gp'}, 'poisonType': 'contact', 'conditions': ['dnd-2024:rule:poisoned'],
     'conditionDuration': {'amount': 3, 'unit': 'hour'}},
    [save('con', 11, 'half'), damage('2d6', 'acid')])
HEADINGS = both('Moss Ooze (1,500 GP)', 'Moosbrei (1.500 GM)')
TRAP = entry(
    'trap', both('Moss Pit', 'Moosgrube'),
    both('*Deadly Trap (Levels 1–4)*\n\n**Trigger:** A step\n\n**Duration:** Instantaneous\n\n'
         'Make a DC 12 Dexterity saving throw or be struck by 1d4 thorns and fall into a 20-foot-deep pit and take 3 (1d6) Piercing damage.\n\n'
         '***Detect.*** A DC 14 Wisdom (Perception) check finds it.\n\n***At Higher Levels.*** It grows.\n\n'
         '| Levels | Save DC | Pit Depth | Damage |\n|---|---|---|---|\n| 5–10 | 15 | 30 feet | 10 (3d6) Piercing |',
         '*Tödliche Falle (Stufen 1–4)*\n\n**Auslöser:** Ein Schritt\n\n**Wirkungsdauer:** Unmittelbar\n\n'
         'Wer einen SG-12-Geschicklichkeitsrettungswurf nicht schafft, wird von 1W4 Dornen getroffen, fällt und erleidet 3 (1W6) Stichschaden. '
         'Die Grube ist sechs Meter tief.\n\n'
         '***Entdecken:*** Ein SG-14-Weisheitswurf (Wahrnehmung) findet sie.\n\n***Auf höheren Stufen:*** Sie '
         'wächst.\n\n| Stufen | Rettungswurf-SG | Grubentiefe | Schaden |\n|---|---|---|---|\n'
         '| 5–10 | 15 | 9 Meter | 10 (3W6) Stich |'),
    {'threats': [{'severity': 'deadly', 'minLevel': 1, 'maxLevel': 4}], 'trigger': both('A step', 'Ein Schritt'),
     'duration': both('Instantaneous', 'Unmittelbar'), 'depth': 20, 'projectiles': '1d4',
     'higherLevels': [{'minLevel': 5, 'maxLevel': 10, 'difficulty': 15, 'depth': 30,
                       'damage': [{'dice': '3d6', 'damageType': 'piercing'}]}]},
    [save('dex', 12), damage('1d6', 'piercing'),
     {'id': 'detect', 'type': 'check', 'stat': 'wis', 'skill': PERCEPTION['id'], 'difficulty': 14}])
CONTAGION = entry(
    'contagion', both('Moss Cough', 'Mooshusten'),
    both('*Magical Contagion*\n\nA Beast that fails a DC 9 Wisdom saving throw has the Frightened condition 1d4 days '
         'after infection. *Clean Moss* ends it.',
         '*Magische Krankheit*\n\nEin Tier, dem ein SG-9-Weisheitsrettungswurf misslingt, hat 1W4 Tage lang nichts und '
         'ist dann verängstigt. *Moos reinigen* beendet das.'),
    {'creatureTypes': ['beast'], 'incubation': {'dice': '1d4', 'unit': 'day'}, 'conditions': ['dnd-2024:rule:frightened'],
     'endedBy': [CLEANSE['id']]}, [save('wis', 9)])
EFFECT = entry(
    'environmental-effect', both('Moss Heat', 'Mooshitze'),
    both('When the temperature is 86 degrees Fahrenheit or higher, a DC 8 Constitution saving throw at the end of each '
         'hour is needed.',
         'Bei Temperaturen ab 30 Grad Celsius ist nach jeder Stunde ein SG-8-Konstitutionsrettungswurf nötig.'),
    {'temperature': {'min': 86}, 'saveInterval': {'amount': 1, 'unit': 'hour'}}, [save('con', 8)])
CURSE = entry(
    'curse', both('Moss Eyes', 'Moosaugen'),
    both('***Moss Eyes.*** Make a DC 13 Charisma saving throw. Repeat it with another DC 13 Charisma saving throw. '
         'The *Clean Moss* spell ends it.',
         '***Moosaugen:*** Lege einen SG-13-Charismarettungswurf ab. Lege später noch einen SG-13-Charismarettungswurf '
         'ab. Der Zauber *Moos reinigen* beendet den Fluch.'),
    {'endedBy': [CLEANSE['id']]}, [save('cha', 13), save('cha', 13, slug='repeat')])
BOULDER = entry(
    'trap', both('Moss Boulder', 'Moosfels'),
    both('*Nuisance Trap (Levels 5–10)*\n\n**Trigger:** A step\n\n**Duration:** Instantaneous\n\n'
         'The boulder gets a +3 bonus on its Initiative roll, and the stone moves 30 feet. It is a Large object that '
         'has AC 12, HP 20, a Damage Threshold of 5, and Immunity to Poison and Psychic damage.\n\n'
         '***At Higher Levels.*** The save is DC 14 at levels 11–16 or DC 16 at levels 17–20.',
         '*Lästige Falle (Stufen 5–10)*\n\n**Auslöser:** Ein Schritt\n\n**Wirkungsdauer:** Unmittelbar\n\n'
         'Der Fels erhält einen Bonus von +3 auf seinen Initiativewurf und bewegt sich in seinem Zug 9 Meter weit. Er '
         'ist ein großer Gegenstand, besitzt eine RK von 12, 20 Trefferpunkte, einen Schadensschwellenwert von 5 und '
         'ist gegen Gift- und psychischen Schaden immun.\n\n'
         '***Auf höheren Stufen:*** Der Wurf hat SG 14 auf den Stufen 11–16 oder SG 16 auf den Stufen 17–20.'),
    {'threats': [{'severity': 'nuisance', 'minLevel': 5, 'maxLevel': 10}], 'trigger': both('A step', 'Ein Schritt'),
     'duration': both('Instantaneous', 'Unmittelbar'),
     'object': {'size': 'large', 'ac': 12, 'hp': 20, 'damageThreshold': 5, 'immunities': ['poison', 'psychic'],
                'initiative': 3, 'speed': 30},
     'higherLevels': [{'minLevel': 11, 'maxLevel': 16, 'difficulty': 14},
                      {'minLevel': 17, 'maxLevel': 20, 'difficulty': 16}]})
RAFT = entry(
    'vehicle', both('Raft', 'Floß'),
    both('A waterborne vehicle. It has a speed of 2½ mph, a crew of 1, 3 passengers, AC 11, and 50 HP.',
         'Ein Wasserfahrzeug. Es hat eine Bewegungsrate von 4 km/h, eine Besatzung von 1, 3 Passagiere, RK 11 und 50 TP.'),
    {'kind': 'water', 'speedMph': 2.5, 'crew': 1, 'passengers': 3, 'ac': 11, 'hp': 50,
     'cost': {'amount': 1000, 'currency': 'gp'}})
SHIPS = {lang: ['| ' + ' | '.join(toolbox.SHIP_COLUMNS[lang]) + f' |\n|---|---|---|---|---|---|---|---|---|\n| {row} |']
         for lang, row in (('en', 'Raft | 2½ mph | 1 | 3 | — | 11 | 50 | — | 1,000 GP'),
                           ('de', 'Floß | 4 km/h | 1 | 3 | − | 11 | 50 | − | 1.000 GM'))}


def faults(changed, headings=HEADINGS, chapters=SHIPS):
    problems = toolbox.check([changed, PERCEPTION, CLEANSE], chapters, lambda _, lang: headings[lang])
    return [(p.lang, p.extra, p.missing) for p in problems]


def with_data(base, **data):
    out = copy.deepcopy(base)
    out['data'] |= data
    return out


def with_roll(base, index, **roll):
    out = copy.deepcopy(base)
    out['rolls'][index] |= roll
    return out


def with_text(base, lang, old, new):
    out = copy.deepcopy(base)
    assert old in out['description'][lang]
    out['description'][lang] = out['description'][lang].replace(old, new)
    return out


class Values(unittest.TestCase):
    def test_right_entries_have_no_problem(self):
        for right in (POISON, TRAP, BOULDER, CONTAGION, CURSE, EFFECT, RAFT):
            self.assertEqual(faults(right), [], right['name']['en'])

    def assert_both(self, changed, found, wanted):
        self.assertEqual(faults(changed), [('en', found, wanted), ('de', found, wanted)])

    def test_rolls(self):
        self.assert_both(with_roll(POISON, 0, difficulty=12), 'saving throws con 11', 'saving throws con 12')
        self.assert_both(with_roll(POISON, 0, stat='wis'), 'saving throws con 11', 'saving throws wis 11')
        self.assert_both(with_roll(POISON, 0, onSuccess='none'), 'half damage on a success yes',
                         'half damage on a success None')
        self.assert_both(with_roll(POISON, 1, dice='2d8'), 'damage 2d6 acid', 'damage 2d8 acid')
        self.assert_both(with_roll(POISON, 1, damageType='cold'), 'damage 2d6 acid', 'damage 2d6 cold')
        self.assertEqual(faults(with_roll(TRAP, 2, difficulty=15)),
                         [('en', 'checks wis Perception 14', 'checks wis Perception 15'),
                          ('de', 'checks wis Wahrnehmung 14', 'checks wis Wahrnehmung 15')])

    def test_one_of_two_equal_rolls_is_missing(self):
        once = CURSE | {'rolls': CURSE['rolls'][:1]}
        self.assert_both(once, 'saving throws cha 13, cha 13', 'saving throws cha 13')

    def test_poison(self):
        self.assert_both(with_data(POISON, poisonType='injury'), 'poisonType contact', 'poisonType injury')
        self.assert_both(with_data(POISON, conditionDuration={'amount': 3, 'unit': 'day'}),
                         'conditionDuration 3 hour', 'conditionDuration 3 day')
        self.assert_both(with_data(POISON, conditions=[]), 'conditions poisoned', 'conditions None')
        self.assert_both(with_data(POISON, cost={'amount': 15, 'currency': 'gp'}), 'cost 1500.0', 'cost 15')
        self.assertEqual(faults(POISON, both('Moss Ooze', HEADINGS['de'])), [('en', 'cost None', 'cost 1500')])

    def test_trap(self):
        self.assert_both(with_data(TRAP, threats=[{'severity': 'nuisance', 'minLevel': 1, 'maxLevel': 4}]),
                         'threats deadly 1-4', 'threats nuisance 1-4')
        self.assertEqual(faults(with_data(TRAP, trigger=both('A step', 'Ein Tritt'))),
                         [('de', 'trigger Ein Schritt', 'trigger Ein Tritt')])
        self.assert_both(with_data(TRAP, projectiles='1d6'), 'projectiles 1d4', 'projectiles 1d6')
        self.assert_both(with_data(TRAP, depth=25), 'depth 20', 'depth 25')
        rows = [{'minLevel': 5, 'maxLevel': 10, 'difficulty': 15, 'depth': 40,
                 'damage': [{'dice': '3d6', 'damageType': 'piercing'}]}]
        self.assert_both(with_data(TRAP, higherLevels=rows), 'higherLevels 5-10: 3d6 piercing, DC 15, depth 30',
                         'higherLevels 5-10: 3d6 piercing, DC 15, depth 40')

    def test_object_and_sentence_of_a_trap(self):
        stone = BOULDER['data']['object']
        self.assert_both(with_data(BOULDER, object=stone | {'speed': 40}),
                         'object large, 12, 20, 5, poison, psychic, initiative 3, speed 30',
                         'object large, 12, 20, 5, poison, psychic, initiative 3, speed 40')
        self.assert_both(with_data(BOULDER, higherLevels=BOULDER['data']['higherLevels'][:1]),
                         'higherLevels 11-16: DC 14 | 17-20: DC 16', 'higherLevels 11-16: DC 14')

    def test_contagion(self):
        self.assert_both(with_data(CONTAGION, creatureTypes=['humanoid']), 'creatureTypes beast', 'creatureTypes humanoid')
        self.assert_both(with_data(CONTAGION, endedBy=[]), 'endedBy dnd-2024:spell:clean-moss', 'endedBy None')
        self.assert_both(with_data(CONTAGION, incubation={'dice': '1d6', 'unit': 'day'}), 'incubation 1d4 day',
                         'incubation 1d6 day')

    def test_environmental_effect(self):
        self.assertEqual(faults(with_data(EFFECT, temperature={'min': 87})),
                         [('en', 'temperature hot 86', 'temperature hot 87'),
                          ('de', 'temperature hot 30', 'temperature hot 31')])
        self.assertEqual(faults(with_data(EFFECT, temperature={'max': 86})),
                         [('en', 'temperature hot 86', 'temperature cold 86'),
                          ('de', 'temperature hot 30', 'temperature cold 30')])
        self.assert_both(with_data(EFFECT, saveInterval={'amount': 1, 'unit': 'minute'}), 'saveInterval 1 hour',
                         'saveInterval 1 minute')

    def test_text_that_differs_from_the_data(self):
        self.assertEqual(faults(with_text(POISON, 'de', 'SG-11', 'SG-13')),
                         [('de', 'saving throws con 13', 'saving throws con 11')])

    def test_field_that_no_text_is_compared_with(self):
        self.assertEqual(faults(with_data(EFFECT, smell=3)), [(None, 'smell', '')])

    def test_vehicle(self):
        wrong = faults(with_data(RAFT, hp=60))
        self.assertEqual(wrong, [(lang, 'hp 50', 'hp 60') for lang in ('en', 'en', 'de', 'de')])
        self.assert_both(with_data(RAFT, kind='air'), 'kind water', 'kind air')
        self.assertEqual(faults(RAFT, chapters=SHIPS | {'de': []}), [('de', '', 'Floß')])
        self.assertEqual(faults(with_text(RAFT, 'en', '50 HP', '55 HP')), [('en', 'hp 55', 'hp 50')])


if __name__ == '__main__':
    unittest.main()
