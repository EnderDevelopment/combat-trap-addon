# Combat Trap — Minecraft Bedrock PvP Add-on

Combat Trap is a multiplayer PvP add-on for Minecraft Bedrock Edition (target version 1.21.71.01) that adds a custom item called the Combat Trap. When a player uses the Combat Trap item while aiming at an enemy, the target is instantly enclosed inside a cage of unbreakable Trap Cage Blocks, forcing a fair one-on-one duel: the trapped player can still move and fight normally inside the arena, but cannot break out, blow up the cage, or teleport away with ender pearls or chorus fruit. The trap runs fully automatically on dedicated Bedrock servers — it only targets the enemy you are looking at, never the user, never traps a player who is already trapped, and cleans itself up by removing all cage blocks as soon as the combat session ends.

## Install

1. Download the `.mcaddon` package.
2. Open the file on any device running Minecraft Bedrock Edition — the game imports both packs automatically.
3. Create or edit a world and activate both packs: **Combat Trap BP** (behavior) and **Combat Trap RP** (resource).
4. Enable the Beta APIs experiment if your game version prompts for it (required for the scripts).
5. Works in single-player worlds and on dedicated Bedrock dedicated servers (BDS).

## Use

1. Give yourself the item:
   `/give @s ctrp:combat_trap`
2. Aim at an enemy within reach (up to 40 blocks) and use the item (right click / use button).
3. A hollow 5x5x3 cage forms around the target. They can fight inside it but cannot break, explode, or teleport out.
4. The cage disappears automatically when combat ends: if no damage is taken or dealt for 10 seconds, when the 30-second time limit is reached, or if the target leaves.
5. Each player can run only one trap at a time, and each target can only be trapped by one trap at a time, keeping PvP fair on busy servers.

## Textures note

The pack references two textures that must be present for visuals:
- `CombatTrap_RP/textures/items/combat_trap.png` (item icon)
- `CombatTrap_RP/textures/blocks/trap_cage.png` (cage block)

Without them the item and block show the missing-texture placeholder; all mechanics still work.

---

More Minecraft Bedrock add-on projects by EnderDevelopment: https://github.com/EnderDevelopment

Project page: https://dash.enderdevelopment.com/community/54ed6566-b29f-4a48-b92b-b14bbc5d5db2?utm_source=github&utm_medium=readme&utm_campaign=auto_publish&utm_content=54ed6566-b29f-4a48-b92b-b14bbc5d5db2
