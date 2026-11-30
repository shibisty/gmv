// English texts of the unreal3 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "title": "Unreal Engine 3",
  "presets": {
    "ut3": {
      "title": "Unreal Tournament 3 — characters, weapons, static meshes, maps",
      "hint": "Open “Game folder” (the Unreal Tournament 3 folder or UTGame/CookedPC): .upk packages are attached automatically, LZO-compressed ones too. Ready-made characters (Персонажи/<faction>/<name>) are assembled from parts — head, torso, shoulder pads, arms, thighs, boots, helmet — by UTGame/Config/DefaultCustomChar.ini (needs the whole game folder); a weapon can be put in the hand (WeaponPoint socket), and red or blue team skins chosen. Separate parts and weapons are SkeletalMesh objects from Characters/*.upk and Weapons/*.upk with AnimSet animations (matched by bone names in all open packages: CH_AnimHuman, CH_AnimKrall…). Static meshes are StaticMesh objects from Environments/*.upk and other packages with materials and textures (MaterialInstanceConstant → diffuse texture). Large character mips are in the main package (CH_…_Male.upk) while _SF packages hold only small ones: open the whole folder. Maps CookedPC/Maps/*.ut3: the level BSP, terrain with its layers, all StaticMesh actors and SkeletalMesh ones in bind pose (Onslaught nodes and cores, flag bases), including meshes an actor takes from its archetype (meshes, materials and textures are inside the map itself). Light shafts and other translucent surfaces are hidden by default; SpeedTree trees are not shown.",
      "archiveLabel": "Open packages…"
    },
    "silent-hill-downpour": {
      "title": "Silent Hill: Downpour (Xbox 360) — characters, monsters, weapons, levels straight from the disc image",
      "hint": "Open the Xbox 360 disc image (.iso) with “Open image…”: the XDVDFS file system is read straight from the image, and all SHGame/CookedXenon/*.xxx packages (big-endian, LZX compression) and the texture caches Textures.tfc, CharTextures.tfc, Lighting.tfc are attached automatically. Characters and monsters are SkeletalMesh objects from parchetype_*_sf.xxx and monsterarchetype_*_sf.xxx with AnimSet animations from the same packages (matched by bone names), weapons come from wpn_*_sf.xxx, separate meshes are StaticMesh objects. Levels are <package>/<package>.ue3lvl in every level package (StaticMesh, StaticMeshCollectionActor collections, BSP, terrain); persistent chapter levels (00_pe_prison, 00_pe_monastery, t00_pe_town…) also have a “+ подуровни” entry: the whole chapter with all its streaming levels (tens of thousands of objects, 15–30 s to open). Xbox 360 textures are untiled from the Xenon layout, large mips come from the .tfc caches; on levels textures are limited to 512×512.",
      "archiveLabel": "Open the .iso image or .xxx packages…"
    },
    "ue3": {
      "title": "Unreal Engine 3 (Gears of War, Mass Effect, BioShock Infinite…) — PSK/PSA export",
      "hint": "Export the model with UModel (UEViewer) to PSK/PSKX (+ PSA for animations, textures as TGA/PNG) and open the export folder with \"Game folder\". Unreal Tournament 3 is read natively (a separate entry)."
    }
  }
};
