---
name: entregar-tarea-controlalo
description: Use when a worker agent is assigned a Controlalo task (one of the PRD tasks T1–T11, a fix for one, or a new change with its own spec), before writing code and again before reporting the task as done.
---

# Entregar una tarea de Controlalo

> El PRD (`docs/PRD.md`), `docs/decisiones.md` y `docs/pendientes.md` son privados: solo existen en la copia local del dueño del repo (git los ignora). Si no los tienes, pídele al coordinador las secciones que necesitas; no los recrees ni los agregues al repo.

## Principio

Una tarea está terminada solo si su evidencia (la del PRD, sección 13.2, o la que pide la spec) existe, `scripts/check.sh` está en verde y el diff toca solo tus rutas. Si no se cumplen las tres, la tarea no está terminada.

## Antes de escribir código

1. Lee `CLAUDE.md`, tu spec y, en el PRD, las secciones que cita tu tarea.
2. Anota tus **rutas permitidas** (las de la tarea). Si necesitas tocar otra, pregúntalo al coordinador con `ask` y espera la respuesta.
3. Si la tarea tiene un punto **Verificar** o una prueba técnica (T2, T5, T6, T11), resuélvelo primero y repórtalo con `ask` cuando la tarea lo pida.
4. Escribe primero las pruebas de la lógica nueva, con datos **inventados**.

## Commits

- Trabaja en tu worktree, en la rama que te dieron. **No hagas `push`** ni abras PR: eso lo hace el coordinador.
- Mensajes en español, con el formato `T<n>: <qué>` para una tarea del PRD, o `<Área>: <qué>` (`App:`, `API:`, `Docs:`, `Infra:`...) para lo demás.
- **Coautoría:** cada commit termina con el pie `Co-Authored-By: Claude <noreply@anthropic.com>`. Nada de "Generated with" ni menciones a agentes o herramientas en el código o los documentos.
- Usa la identidad de git del repo, sin cambiarla. Comprueba que `git log -1 --format=%ae` termine en `@users.noreply.github.com`.

## Antes de reportar

```
scripts/check.sh            # completo, sin saltar pasos
git diff --stat main...HEAD # solo tus rutas
git status                  # limpio
```

Al limpiar archivos temporales, escribe `rm` con rutas literales o con `"${VAR:?}"`. Un `rm` con `$VAR/*` abre un aviso de permiso que nadie contesta, y el comando entero no se ejecuta. Si en ese comando revertías un cambio temporal, el cambio se queda.

Si `check.sh` falla por algo ajeno a tu tarea (por ejemplo, falta una herramienta en la máquina), repórtalo como bloqueo. No lo desactives, no lo saltes y no lo "arregles" fuera de tus rutas.

## Reporte (`worker_done`)

1. **Entregado:** archivos y funciones principales.
2. **Evidencia:** la que pide el PRD para tu tarea, más el final de la salida de `scripts/check.sh`.
3. **Decisiones:** lo que elegiste donde el PRD no decidía, con una línea de motivo cada una (el coordinador las pasa a `docs/decisiones.md`).
4. **Dudas abiertas y bloqueos.**

## Señales de alarma: detente

- "Uso un correo o monto real para que la prueba sea realista": invéntalo.
- "Desactivo esta verificación porque falla en mi máquina": repórtalo como bloqueo.
- "Ya que estoy, mejoro este archivo de otra tarea": pídelo al coordinador.
- "Leo `~/.controlalo/patrones.txt` para ver qué busca": está prohibido; solo ejecutas la verificación.
- "Las pruebas pasan, así que la evidencia sobra": la evidencia es lo que se revisa.
