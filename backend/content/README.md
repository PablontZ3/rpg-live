# Contenido del juego

Todo se amplía editando estos JSON y reiniciando el backend; no hace falta tocar código. Al arrancar, el backend avisa en el log de las habilidades mal escritas y de los ids que no existen.

## Habilidades (`skills.json`)

Una habilidad hace daño (`damageSource`), tiene `effects`, o las dos cosas.

| Campo | Qué hace |
| --- | --- |
| `damageSource` | `"weapon"` (arma equipada + `bonusDamageDie`) o `"stat"` (`damageDie` + `mainStat`). Un enemigo usa siempre el `damage` de su ficha |
| `damageMultiplier`, `accuracyBonus`, `critBonus` | Ajustes del golpe. `critBonus` es una fracción: `0.2` es +20 % |
| `target` | `"enemy"` (se puede apuntar también a un aliado, con confirmación), `"ally"` o `"self"`. Si falta: enemigo si hace daño, uno mismo si no |
| `range` | Alcance en casillas. Si falta: con arma, hasta donde llegue el arma equipada; en el resto, 3 |
| `area` | Casillas alrededor del objetivo que también reciben el golpe, o `"all"` para todos los enemigos |
| `school` | `"magic"` se compara con la Armadura Mágica. Un silencio impide todas menos las `"physical"` y las que no tienen `school` |
| `cost` | Recurso que gasta un personaje. Los enemigos no pagan |
| `rankBonuses` | Valores que sustituyen a los anteriores según el rango aprendido, incluido `effects` |

### Efectos

`"effects"` es una lista. Cada efecto lleva `type` y, si quieres:

- `on`: `"target"` (por defecto), `"self"`, `"allies"` (el bando de quien la usa, incluido él) o `"enemies"`.
- `chance`: probabilidad de 0 a 1.

| `type` | Campos | Qué hace |
| --- | --- | --- |
| `status` | `statusId`, `duration` | Aplica un estado de `status_effects.json` |
| `heal` | `dice`, `stat`, `multiplier`, o bien `maxHpRatio` | Cura |
| `revive` | `maxHpRatio` | Levanta a un aliado caído |
| `lose_hp` | `maxHpRatio` | Sacrifica vida, sin llegar a derribar |
| `life_steal` | `ratio` | Cura esa fracción del daño hecho |
| `movement` | `amount` | Movimiento extra este turno |
| `summon` | `enemyId`, `count`, `duration` | Invoca criaturas de `enemies.json` en su bando. Sin `duration`, hasta que caigan |

En una habilidad de daño, los efectos sobre el objetivo se aplican solo si impacta. En las demás, un enemigo puede resistirse: se usa `chance` si está definida y, si no, una tirada contra su Armadura Mágica.

```json
{
  "id": "blood_rite",
  "name": "Rito de Sangre",
  "target": "self",
  "cost": 10,
  "effects": [
    { "type": "lose_hp", "maxHpRatio": 0.1 },
    { "type": "status", "statusId": "bloodlust", "duration": 3 }
  ],
  "description": "..."
}
```

## Estados (`status_effects.json`)

Una duración de N son N turnos de quien lo lleva. Repetir un estado renueva su duración, no lo acumula. Todos se van al acabar el combate.

| Campo | Qué hace |
| --- | --- |
| `numericEffect` | `damage_per_turn`, `heal_per_turn`, `skip_turn` (pierde el turno entero) o `cannot_use_main_action` (no puede atacar, pero sí moverse y usar un objeto), con su `value` |
| `modifiers` | `stats` (`{"str": 4}`), `armor`, `magicArmor`, `accuracy` (puntos de d20), `crit` (puntos de %), `movement`, `damageMultiplier`, `damageTakenMultiplier` y `weaponDamage` (sustituye al arma, para transformaciones). CON no cambia la vida máxima |
| `absorb` | Daño que absorbe antes de perder vida |
| `reflectDamage` | Fracción del daño recibido que vuelve al atacante |
| `onWeaponHit` | `{ "statusId", "duration" }` que aplica al golpear con el arma |
| `evadeNextAttack` | Esquiva el próximo ataque y se gasta |
| `repeatNextSpell` | El próximo hechizo de daño se lanza dos veces y se gasta |
| `blocksMagic` | Impide las habilidades con `school` mágica |
| `turnsAgainstAllies` | Un enemigo ataca a los suyos |

## Enemigos (`enemies.json`)

`defense` es su protección y `accuracy`, los puntos que suma a cada tirada para acertar (0 si falta). `skills` son ids de `skills.json`. `skillChance` (opcional, 0.35 por defecto) es la probabilidad de usar una en vez del ataque básico. La IA no repite mejoras activas, se cura solo si está herida e invoca solo si no le quedan invocados.

## Objetos (`items.json`)

`equipable.slot` es la única ranura en la que cabe; los anillos y accesorios valen para sus dos ranuras. `armorBonus` y `equipmentBonus` (defensa mágica) suman en cualquiera (los 5 primeros puntos cuentan enteros y, del resto, uno de cada 4); `weaponDamage`, solo en `mainHand`.

Además, `equipable` admite estos efectos, que solo funcionan con el objeto puesto:

| Campo | Efecto |
|---|---|
| `range` | Casillas a las que llega el arma. Si falta, 1 |
| `onWeaponHit` | Lista de `{ "statusId", "duration" }` que aplica al golpear con el arma |
| `lifeSteal` | Fracción del daño hecho que se recupera como vida (`0.15` = 15 %) |
| `regeneration` | Vida que recupera al empezar cada turno de combate |

La descripción de un objeto no hace nada por sí sola: si promete un efecto, tiene que estar en sus campos.

Un consumible lleva `usable`, con uno de estos efectos:

| `effect` | Campos | Qué hace |
|---|---|---|
| `heal`, `restore_mana` | `value` | Cura vida o recurso |
| `cure_status` | `statusId` | Quita un estado |
| `apply_status` | `statusId`, `duration`, `target` | Aplica un estado de `status_effects.json` a uno mismo (sin `target`), a un `enemy` o a los `enemies_in_range` |
| `revive` | `target: "fallen_ally"`, `hpPercent` | Levanta a un compañero caído |
| `teleport` | — | Lleva a la casilla libre más lejana de los enemigos |
| `damage` | `value`, `target` | Daño fijo a un `enemy` o a los `enemies_in_range` |

Los que apuntan a enemigos admiten `range` (casillas) y `targetCategories` (categorías de `enemies.json`). En combate, usar un objeto o cambiar de equipo es la acción secundaria del propio turno; si no fuera a tener efecto, no se gasta.

### Precios

`price` es lo que cuesta en una tienda; sin él, ninguna lo vende. Al venderlo se cobra `sellPrice` o, si falta, la mitad de `price`. Sin ninguno de los dos, nadie lo compra (objetos de misión).

## Tiendas (`shops.json`)

El máster abre una de estas cuando el grupo llega a un sitio con tienda. El surtido es ilimitado y toda tienda compra cualquier objeto con precio.

| Campo | Qué hace |
| --- | --- |
| `items` | Ids sueltos de `items.json` |
| `categories` | Todo lo que tenga precio de esas categorías |
| `maxPrice` | Tope de precio para lo que entra por `categories` |

## Recetas (`recipes.json`)

```json
{
  "id": "frost_blade",
  "itemId": "frost_blade",
  "quantity": 1,
  "gold": 20,
  "ingredients": [{ "itemId": "longsword" }, { "itemId": "moonstone", "quantity": 2 }]
}
```

`itemId` es lo que se fabrica; `quantity` es 1 si falta, y `gold` es opcional. Cualquier objeto sirve de ingrediente. El backend avisa al arrancar si lo fabricado se vende por más de lo que cuesta hacerlo.

## Equipo inicial (`classes.json`)

`startingItems` (`[{ "itemId", "quantity" }]`) y `startingGold`. Lo equipable va puesto en su ranura si está libre; el resto, a la mochila. Solo afecta a los personajes nuevos.

## Trasfondos (`backgrounds.json`)

El jugador elige uno al crear el personaje, y antes de confirmar ve con qué empezará.

| Campo | Qué hace |
| --- | --- |
| `name`, `description`, `flavor` | Lo que se lee al elegirlo |
| `statModifiers` | Se suman a los de raza y clase |
| `items` | `[{ "itemId", "quantity" }]` que se añaden al equipo de la clase. Se colocan antes que él: si los dos dan un yelmo, el del trasfondo va puesto y el otro a la mochila |
| `replaceItems` | `[{ "itemId", "with" }]`: si la clase da `itemId`, se cambia por `with`, que debe ir en la misma ranura. Con las demás clases no hace nada |
| `gold` | Se suma al `startingGold` de la clase |

```json
{
  "id": "hunter",
  "name": "Cazador",
  "description": "...",
  "statModifiers": { "dex": 1, "wis": 1 },
  "items": [{ "itemId": "health_potion" }],
  "replaceItems": [{ "itemId": "shortbow", "with": "longbow" }],
  "gold": 20
}
```

Para cambiar un arma usa `replaceItems`, no `items`, y elige otra que use el mismo atributo: un mago con un arma de Fuerza apenas haría daño. Los que vienen con el juego suman 2 puntos de atributo y entre 50 y 75 de oro en objetos y monedas; `npm test` lo comprueba.
