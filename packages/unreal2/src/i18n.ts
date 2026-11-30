// English texts of the unreal2 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "title": "Unreal Engine 1–2",
  "presets": {
    "lineage2": {
      "title": "Lineage II (Unreal Engine 2) — static meshes, characters and monsters",
      "hint": "Open “Game folder” (the client folder with StaticMeshes, Animations, Textures, SysTextures) — the packages are decrypted and attached automatically. Static meshes are StaticMesh objects from .usx, characters and monsters are SkeletalMesh objects from .ukx with the animations of their package; textures and materials (Shader, FinalBlend) come from .utx. Maps MAPS/xx_yy.unr show the terrain with its layers and every StaticMeshActor (meshes and textures come from the open packages). Lineage2Ver111/121 encryption is supported (Prelude, C1–C4); the RSA of later chronicles (Ver41x) is not.",
      "archiveLabel": "Open packages…"
    },
    "unreal-gold": {
      "title": "Unreal Gold (Unreal Engine 1) — monsters, weapons, items, maps",
      "hint": "Open “Game folder” (the Unreal / Unreal Gold folder with System, Textures, Maps): the packages are attached automatically. Monsters, weapons and items are LodMesh objects from System/*.u (UnrealShare, UnrealI, UPak) with vertex animation (skins set by a class are taken from the classes using the mesh) and the package textures; maps Maps/*.unr show the level BSP with textures from Textures/*.utx doors, lifts and platforms (Mover) in their initial position, and mesh actors (decorations, items, monsters) in the first frame of their animation, with the mesh, skins and scale taken from the classes in System/*.u. Procedural textures (fire, water) are shown as stills.",
      "archiveLabel": "Open packages…"
    },
    "ut99": {
      "title": "Unreal Tournament (UT99, Unreal Engine 1) — characters, weapons, maps",
      "hint": "Open “Game folder” (the Unreal Tournament folder with System, Textures, Maps): the packages are attached automatically. Characters, weapons and items are LodMesh objects from System/*.u (Botpack, UnrealShare, UnrealI) with vertex animation; skins set by a class (Skin, MultiSkins, for players DefaultSkinName from Textures/*Skins.utx) are taken from the classes using the mesh, the class can be chosen; maps Maps/*.unr show the level BSP with textures from Textures/*.utx doors, lifts and platforms (Mover) in their initial position, and mesh actors (decorations, items, monsters) in the first frame of their animation, with the mesh, skins and scale taken from the classes in System/*.u. Procedural textures (fire, water) are shown as stills.",
      "archiveLabel": "Open packages…"
    },
    "ut2004": {
      "title": "Unreal Tournament 2004 — characters, weapons, vehicles, static meshes and maps",
      "hint": "Open “Game folder” (the UT2004 folder with Animations, StaticMeshes, Textures, Maps): the packages are attached automatically. Characters, weapons and vehicles are SkeletalMesh objects from .ukx with animations, static meshes are StaticMesh objects from .usx, textures and materials come from .utx. Maps Maps/*.ut2 show the level BSP, the terrain, every StaticMeshActor and the actors that take their mesh from their class in System/*.u (chargers, weapon bases, pickups, weapon lockers); bases show the items they spawn at run time (the weapon of WeaponType, health and power-ups of PowerUp), Onslaught factories show their vehicles (SkeletalMesh in bind pose, needs Animations/ONS*.ukx), brush doors and lifts are in their initial position. Vertex-animated VertMesh models (SkaarjPack monsters, flags, effects) come from System/*.u.",
      "archiveLabel": "Open packages…"
    },
    "splinter-cell": {
      "title": "Splinter Cell (Unreal Engine 2) — characters, animations, static meshes and maps",
      "hint": "Open “Game folder” (the Splinter Cell folder with animations, staticmeshes, textures, maps, system): the packages are attached automatically. Characters and vehicles are SkeletalMesh objects from animations/*.ukx with animations (Splinter Cell compressed tracks), static meshes are StaticMesh objects from staticmeshes/*.usx, textures and materials come from textures/*.utx. Maps maps/*.scl show the level BSP, every StaticMeshActor and the actors whose class in system/*.u gives a mesh.",
      "archiveLabel": "Open packages…"
    },
    "splinter-cell-ct": {
      "title": "Splinter Cell: Chaos Theory (Unreal Engine 2.5) — characters, animations, static meshes and maps (single player and Versus)",
      "hint": "Open “Game folder” (the Chaos Theory folder with Data and System): the single-player packages live in the System/dynamic-pc.umd container and are attached automatically. Static meshes are StaticMesh objects (packed vertices, triangle strips), SCX_* materials with their base texture; characters and vehicles are SkeletalMesh objects with animations (the sets in NPC.ukx, ESam.ukx are matched by skeleton); maps Data/Maps/*.scl show the BSP, static meshes and actors. For the Versus multiplayer open the Versus folder on its own: the Packages/* packages (names and strings are encrypted, .sdc maps and .utc textures are zlib-compressed), spies and mercenaries from Animations/SPerso.ukx with animations.",
      "archiveLabel": "Open packages…"
    },
    "splinter-cell-da": {
      "title": "Splinter Cell: Double Agent (Unreal Engine 2.5) — the single-player campaign (levels, characters with animations) and multiplayer",
      "hint": "Open “Game folder” (the Double Agent folder). The single-player campaign (SCDA-Offline) is stored not as packages but as linear load streams: System/*.ulnc (a level), System/HighResTex/*.tlnc (the level's textures), System/Common.lin and HighResTex/CommonTex.lin (shared packages) — each with its .hlnc / .hln log next to it. Following the log, the pieces of the original packages are taken from the stream (the .unr map, .usx static meshes, .utx textures, .ukx characters); a package is gathered from all opened streams, and the objects whose data the streams hold are listed. Maps are Maps/*.unr in their level's stream: BSP, static meshes, NPCs in the bind pose; Unreal3Material materials lead to the colour map (…_d). Characters are SkeletalMesh objects from Animations/*.ukx (ESam, npc, Female, Moss…) with body animations (sets matched by skeleton; facial sets are not read yet). Multiplayer (SCDA-Online): the Packages/* packages (versions 174–275: name references with a hash, actor properties in MS_* structs); spies, mercenaries and weapons from _Common/Animations (SC4_PERSO.ukx, SC4_Weapon.ukx); maps */MapsPC/*_VS.sds.",
      "archiveLabel": "Open streams or packages…"
    },
    "splinter-cell-conviction": {
      "title": "Splinter Cell: Conviction (Ubisoft LEAD, Unreal Engine 2.5) — characters, animations, static meshes and maps",
      "hint": "Open “Game folder” (the Conviction folder with src/system/UMDS): the .umd containers (pages compressed with Xbox 360 LZX) are attached automatically. The packages inside are sparse — every level holds only the parts it needs, the headers of the shared packages are in Conviction.umd — so the .umd files are opened together. Static meshes are StaticMesh objects from staticmeshes/*.usx (geometry in LeadMesh objects, by section); the list shows only the meshes whose data is in the opened containers. Textures: the section's material → its LeadMaterial in textures/*.utx → the colour map by id in the .ass next to the .umd (DXT1/DXT5/L8). Maps maps/*.unr (in their level's container) show every actor with a StaticMesh (StaticMeshActor, GI_* objects, rigid bodies); the levels have no BSP; NPCs stand on the maps by their LegoPreset, in the bind pose. Characters and NPC parts are SkeletalMesh objects from animations/*.ukx with their skeleton (bones in the object itself, big-endian) and textures. Animations come from data/AnimationsBundle/Pc/**/Animations.bundle (names in the .bundleDebugInfo next to it): Sam gets the sam_* clips and the level scenes with him, NPCs the other body clips; they are read on selection. Body bone rotations are packed into 32 bits, the root follows the character's path from the start of the clip; the face is not animated by these clips. Assembled NPCs are the LegoPreset objects of animations/legopresets/*.ulx (.ue2lego entries): head, torso, hands, legs and feet on one skeleton, hats, glasses and gear on their bones, with the NPC animations.",
      "archiveLabel": "Open .umd…"
    },
    "splinter-cell-blacklist": {
      "title": "Splinter Cell: Blacklist (Ubisoft LEAD, Unreal Engine 2.5) — static meshes, characters with animations and maps",
      "hint": "Open “Game folder” (the Blacklist folder with src/SYSTEM/UMDs) or the .umd files you need together with their .ass: the containers are built as in Conviction (EPCK, Xbox 360 LZX pages, sparse packages), but the data is not XORed and the packages are version 102. Mesh geometry (LeadMesh) and textures are in the .ass next to the level's .umd; a resource is found by the CRC-32 of the object path “package.group.name”. Static meshes are StaticMesh objects from staticmeshes/*.usx (only those whose data is in the opened containers are listed); maps maps/*.unr show every actor with a StaticMesh. Characters, gear parts and weapons are SkeletalMesh objects from animations/*.ukx (mostly in the uncompressed PEC-Main.umd and PEC-ADV.umd with their .ass) with their skeleton and textures; animations come from data/AnimationsBundle/PC/**/Animations.bundle (LZX-packed clips without names: the list shows the bundle's folder and hash, e.g. SamStand/1a2b3c4d; Sam gets the Sam* folders, the others npc*, Civ, Common, Multi, ADV, COOP; body clips are picked by their bone masks); characters are made of parts (head, torso, pants, gloves…), each part is its own entry. Levels are split into several .umd files (…_Global_00_strm, _01_strm_a/b…): open them together.",
      "archiveLabel": "Open .umd…"
    },
    "unreal2-awakening": {
      "title": "Unreal II: The Awakening — characters, creatures, weapons, static meshes, maps",
      "hint": "Open “Game folder” (the Unreal II folder with StaticMeshes, textures, Maps): the packages are attached automatically. Characters and creatures are Golem models Meshes/*/*.gem with the .dds textures next to them, a skeleton and animations (marines, mercenaries and Skaarj share animations from Meshes/Characters/Biped/*Anims.gem, attached automatically: the set the blueprint's scripts refer to, another one in the “Animations” choice). Character blueprints assemble the body with heads, helmets and armour from the neighbouring .gem files (choose the “Character” and parameters such as Head). Weapons, turrets and ships are assembled from Golem blueprints: StaticMesh parts from StaticMeshes/*.usx on the skeleton bones; the first-person view comes with the PlayerHand.gem hands and the shared hand and weapon animations (choose the assembly: FP / TP). Static meshes are StaticMesh objects from .usx; maps Maps/*.un2 show the BSP, the terrain and StaticMeshActor objects.",
      "archiveLabel": "Open packages…"
    },
    "ue2": {
      "title": "Unreal Engine 2 (UT2004, Splinter Cell, Postal 2…) — PSK/PSA export",
      "hint": "Export the model with UModel (UEViewer) to PSK/PSKX (+ PSA for animations, textures as TGA/PNG) and open the export folder with \"Game folder\". Lineage II, UT2004 and Unreal II packages are read natively (separate entries)."
    }
  }
};
