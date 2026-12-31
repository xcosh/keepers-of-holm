# Keepers of Holm

![The snowbound town of Holm: a fir tree, the bonfire in the square and the gate to the catacombs](preview.jpg)

### [▶ Play in your browser](https://xcosh.github.io/keepers-of-holm/)

[По-русски](#хранители-хольма)

A top-down action RPG that runs in your browser: a swordsman, a snowbound town called Holm, and catacombs that are never the same twice.

The dead are climbing to the surface. You go down into the catacombs, bring back the keepers’ crystals and seal the gate with them to hold off the onslaught. A seal takes six crystals: one from each of the three floors, and the great crystal of the Sanctum counts for three.

- Three difficulty levels, sixty hero levels, and nine combat skills with three variants each.
- Six kinds of catacombs and four layouts, with different lighting, water and monsters every time.
- Ten kinds of enemies and three bosses, each with tricks of its own.
- The game is in English and Russian. You can change the language on the title screen or in the settings.

| | |
| --- | --- |
| ![Holm at night](screen-town.jpg) | ![Blades of light cut through the dead in the Ossuary](screen-crypt.jpg) |

**You need** a computer with a mouse and a keyboard, and a recent Chrome, Edge or Firefox. There is nothing to install. Phones and tablets are not supported. If the game stutters, lower the graphics quality in the settings.

**Saves.** Your heroes are kept in the browser you play in. Clearing the site’s data deletes them.

**Offline.** Code → Download ZIP, unpack it and open `index.html`: the whole game is in that one file. It keeps its own heroes, separate from the website’s.

**Feedback.** The “Feedback” button on the title screen opens a Google form. The game itself sends nothing. There are no ads, trackers or accounts.

**Details.** All the rules are in [RULES.md](RULES.md). Beware: they give away the surprises too.

## Controls

| Action | Keys |
| --- | --- |
| Move, attack, pick up, talk | left mouse button |
| Move without the mouse | WASD, ↑ and ↓ |
| Skills | right mouse button, 1–8 |
| Repeat a skill that has no cooldown | hold its button; you can hold the left mouse button too |
| Put another skill on a button | click the skill on the bottom bar |
| Dash through enemies | Space |
| Flask | Q |
| Open, talk, pick up the nearest item | E |
| Attack without moving | Shift and left mouse button |
| Portal to town | R |
| Bag, skill stars, map | I, T, Tab |
| Hide the helm without taking it off | the eye in the corner of the helm slot, in the bag window |
| Turn the camera | hold the mouse wheel and drag, or ← and → |
| Zoom | turn the wheel |
| Reset the camera | Home |
| Close a window | Esc; a click outside closes any window except the map and the stars |
| Menu | Esc |

## Building from source

You need Python 3.8 or newer on Linux x86-64. npm is not needed.

```sh
python3 tools/setup.py    # once: download three.js, esbuild and the fonts, verify the checksums
python3 tools/build.py    # build index.html
python3 tools/perevod.py  # check that every line of the game has an English translation
```

The code is in `src`: `core` holds the shared functions, `gfx` the graphics, `world` the catacombs and the town, `game` the rules, combat and enemies, and `ui` the windows. The Russian strings are right in the code, inside `_t(…)`, and their English counterparts are collected in `src/en.js`. The comments are in Russian.

## Copyright

© 2026 Xenia Cosh. All rights reserved. You are free to play the game and to download it for yourself. The code is here to read: changing it, publishing copies or using parts of it in your own projects is allowed only with permission. The game comes as is, without any warranty.

Made with the help of Claude, an AI assistant.

The game also contains work by other people: three.js, fonts, a few well-known formulas and four sound recordings. See [CREDITS.md](CREDITS.md) for who made them and [THIRD-PARTY-LICENSES.txt](THIRD-PARTY-LICENSES.txt) for the full licenses.

---

# Хранители Хольма

### [▶ Играть в браузере](https://xcosh.github.io/keepers-of-holm/?lang=ru)

Ролевая игра с видом сверху: мечник, снежный город Хольм и катакомбы, которые каждый раз другие.

Мёртвые поднимаются на поверхность. Герой спускается в катакомбы, собирает кристаллы хранителей и запечатывает ими врата, чтобы сдержать натиск. Для печати нужно шесть кристаллов: по одному с каждого из трёх ярусов, а великий кристалл из чертога под ними считается за три.

- Три сложности, шестьдесят уровней героя, девять боевых навыков, и у каждого три облика.
- Шесть видов катакомб и четыре планировки, а свет, вода и монстры всегда разные.
- Десять видов врагов и три босса, у каждого свои приёмы.
- Играть можно на английском и на русском. Язык переключается на стартовой странице, вверху справа, и в настройках.

**Что нужно.** Компьютер с мышью и клавиатурой и свежий Chrome, Edge или Firefox. Ставить ничего не надо. На телефоне и планшете играть не получится. Если картинка тормозит, понизьте её качество в настройках.

**Сохранения.** Герои хранятся в том браузере, где вы играете. Если очистить данные сайта, они пропадут.

**Без сети.** Code → Download ZIP, распакуйте архив и откройте `index.html`. Вся игра лежит в этом одном файле. Герои у него свои, с сайта они не перейдут.

**Отзыв.** На стартовой странице есть кнопка «Отзыв», она открывает анкету на сайте Google. Сама игра ничего не отправляет. В ней нет ни рекламы, ни слежки, ни регистрации.

**Подробности.** Все правила собраны в [RULES.ru.md](RULES.ru.md). Осторожно, там раскрыты и сюрпризы.

## Управление

| Действие | Клавиши |
| --- | --- |
| Идти, бить, поднять, поговорить | левая кнопка мыши |
| Идти без мыши | WASD, ↑ и ↓ |
| Навыки | правая кнопка мыши, 1–8 |
| Повторять навык без перезарядки | держать его кнопку, можно вместе с левой |
| Сменить навык на кнопке | щёлкнуть по нему на нижней панели |
| Рывок сквозь врагов | пробел |
| Фляга | Q |
| Открыть, поговорить, поднять ближайшую вещь | E |
| Бить, не сходя с места | Shift и левая кнопка |
| Портал в город | R |
| Сумка, звёзды навыков, карта | I, T, Tab |
| Спрятать шлем, не снимая его | глаз в углу ячейки шлема, в окне сумки |
| Повернуть камеру | зажать колесо и вести мышь; либо клавиши ← и → |
| Приблизить, отдалить | крутить колесо |
| Вернуть камеру на место | Home |
| Закрыть окно | Esc; все окна, кроме карты и звёзд, можно закрыть и щелчком мимо |
| Меню | Esc |

## Сборка из исходников

Нужен Python 3.8 или новее на Linux x86-64, npm не нужен.

```sh
python3 tools/setup.py    # один раз: скачать three.js, esbuild и шрифты, сверить контрольные суммы
python3 tools/build.py    # собрать index.html
python3 tools/perevod.py  # проверить, что у каждой строки игры есть английский перевод
```

Код лежит в `src`: `core` — общие функции, `gfx` — графика, `world` — катакомбы и город, `game` — правила, бой и враги, `ui` — окна. Русские строки стоят прямо в коде, внутри `_t(…)`, а их английские переводы собраны в `src/en.js`.

## Права

© 2026 Xenia Cosh. Все права защищены. Играть в игру и скачивать её для себя можно свободно. Код открыт для чтения, а менять его, выкладывать копии и брать части в свои проекты можно только с разрешения. Игра предоставляется как есть, без гарантий.

Игра сделана с помощью ИИ-помощника Claude.

В игре есть и чужие работы: three.js, шрифты, несколько известных формул и четыре звукозаписи. Чьи они и под какими лицензиями, написано в [CREDITS.md](CREDITS.md), а полные тексты лицензий лежат в [THIRD-PARTY-LICENSES.txt](THIRD-PARTY-LICENSES.txt).
