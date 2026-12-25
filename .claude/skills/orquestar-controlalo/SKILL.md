---
name: orquestar-controlalo
description: Use when coordinating Controlalo PRD tasks with Orca workers - starting a wave, writing a worker spec, handling a finished worker, opening or merging a PR, or recording a decision.
---

# Orquestar Controlalo

**REQUIRED SUB-SKILL:** Use orchestration (Orca) for the commands themselves. Este documento fija el **qué** y el **quién** de este proyecto.

> El PRD (`docs/PRD.md`), `docs/decisiones.md` y `docs/pendientes.md` son privados: solo existen en la copia local del dueño del repo (git los ignora). Si no los tienes, pídele al coordinador las secciones que necesitas; no los recrees ni los agregues al repo.

La v1 (T1–T11) está terminada y desplegada. Los cambios nuevos siguen el mismo ciclo, con una spec propia en lugar de una tarea del PRD.

## Roles

| Rol | Agente Orca | Tareas |
|---|---|---|
| Líder (tú) | Opus | Specs, push, PR, merge, `docs/decisiones.md` |
| Programador C# y app | `claude --model claude-sonnet-5-6` | T1, T3, T4, T6, T7, T8, T11 |
| Revisor | `claude --model claude-opus-5-6`, un worker nuevo por PR | Nunca el autor de la tarea |

Como máximo **3 agentes a la vez** (contando revisores): el equipo del usuario se calienta. Oleadas del PRD (13.2): T1 → T2, T3, T5, T6 → T4, T7 → T8, T11 → T9 → T10.

## Spec de un worker

Cada spec es autocontenida e incluye:
1. La tarea: `T<n>` y la sección del PRD que hay que leer (cópiala en la spec: el worker puede no tener el PRD), o el cambio nuevo descrito por completo.
2. Las rutas que puede editar y la rama `t<n>-<nombre>` (o `<area>-<nombre>` fuera del PRD). Crea antes el worktree con `orca worktree create --repo path:<repo> --name t<n>-<nombre> --branch t<n>-<nombre> --base-branch main --no-parent` y arranca el worker con `--worktree path:<ruta>`. Así la rama no lleva tu usuario como prefijo.
3. "Carga y sigue `.claude/skills/entregar-tarea-controlalo/SKILL.md`". Si el agente no carga skills, que lea ese archivo directamente.
4. La evidencia del PRD que demuestra que terminó.
5. "Commits con el pie `Co-Authored-By: Claude <noreply@anthropic.com>`, sin 'Generated with'; no hagas push".

## Ciclo de cada tarea

1. El worker termina (`worker_done`) → lee su reporte.
2. Rebase de la rama sobre `main`, `git push -u origin <rama>` y `gh pr create`.
3. Lanza un revisor con la skill `revisar-pr-controlalo`, la rama y la tarea.
4. **Puerta de merge**: se fusiona solo si se cumple **todo**:
   - el veredicto del revisor es `APROBADO`;
   - `scripts/check.sh` está en verde sobre la rama ya rebasada;
   - CI está en verde (`gh pr checks`), cuando exista.
5. Si falla algo: `send` al **mismo** worker con los bloqueantes y repite desde el paso 2 cuando termine.
6. Merge **local** para conservar la identidad `noreply`: `git checkout main && git merge --ff-only <rama> && git push origin main`. GitHub marca el PR como fusionado. No uses el botón de merge ni el squash de GitHub, porque firmarían con otro correo.
7. Pasa a `docs/decisiones.md` las decisiones del reporte, en el formato de abajo.
8. Solo entonces lanza las tareas que dependían de esta.

## Paradas obligatorias con el usuario

- T7: maquetas de Inicio y Movimientos (puerta de diseño, PRD 11).
- T11: la elección entre A y B se registra; si el resultado es dudoso, se pregunta.
- Cualquier paso en la nube: despliega el usuario. Ningún agente despliega, crea ni borra recursos, y ningún cambio con costo nuevo se hace sin su aprobación.
- Cualquier cosa que contradiga el PRD.

## Formato de `docs/decisiones.md`

```
## D-<nn>. <título> (<fecha>, T<n>)
**Contexto:** ... **Decisión:** ... **Motivo:** ... **Alternativas descartadas:** ...
```

## Errores comunes

- Fusionar con el revisor aprobando pero `check.sh` en rojo "por algo ajeno": no se fusiona; se arregla o se pregunta.
- Arreglar tú el código del worker: los arreglos vuelven a su autor.
- Lanzar la oleada siguiente antes de fusionar la anterior.
- Que el revisor sea el mismo agente que el autor.
