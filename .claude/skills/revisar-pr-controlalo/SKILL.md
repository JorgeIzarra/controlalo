---
name: revisar-pr-controlalo
description: Use when reviewing a Controlalo pull request or task branch before merge, or when asked whether a Controlalo change meets the PRD.
---

# Revisar un PR de Controlalo

> El PRD (`docs/PRD.md`), `docs/decisiones.md` y `docs/pendientes.md` son privados: solo existen en la copia local del dueño del repo (git los ignora). Si no los tienes, pídele al coordinador las secciones que necesitas; no los recrees ni los agregues al repo.

## Principio

Revisas contra el **PRD**, no contra tu gusto. El veredicto es binario: `APROBADO` o `CAMBIOS`. Un solo hallazgo bloqueante significa `CAMBIOS`. No editas el código: solo informas.

## Cómo

1. Lee la tarea en el PRD (13.2) o la spec del cambio, y las secciones que cita. Lee también `CLAUDE.md`.
2. `git diff main...<rama>` completo, más el código conectado (quién llama a lo que cambió).
3. Ejecuta `scripts/check.sh` en la rama. No basta con fiarte del reporte del autor.
4. Recorre la lista de abajo. Cada hallazgo lleva archivo:línea, qué falla, qué sección del PRD incumple y cómo se arregla.

## Lista (bloqueante = ⛔)

| | Qué comprobar |
|---|---|
| ⛔ | El diff toca solo las rutas de la tarea (13.2 "Edita", o las de la spec) |
| ⛔ | La evidencia de la tarea existe y `check.sh` está en verde |
| ⛔ | No hay datos reales: correos, nombres, tarjetas o montos reales. Los ejemplos y las capturas son inventados (capturas solo en modo simulado). No se lee la lista privada, y no se versionan los documentos privados de `docs/` |
| ⛔ | Identidad: `git log main..<rama> --format='%ae%n%ce%n%B'` con correos `noreply`, el pie `Co-Authored-By: Claude <noreply@anthropic.com>` y sin "Generated with" |
| ⛔ | Ningún secreto en el código, en Bicep, en archivos de parámetros ni en el build de la app |
| ⛔ | `/ingest/*` no abre conexión a SQL (9.6), y hay una prueba que lo demuestra |
| ⛔ | Autenticación (10.1–10.5): las pruebas de 10.4 que tocan a la tarea existen; cada credencial abre solo lo suyo; la clave se compara en tiempo constante |
| ⛔ | El MCP y los logs no exponen últimos 4 dígitos, IDs de Gmail, notas, cabeceras ni cuerpos (9.5, 10.6) |
| ⛔ | Reglas de negocio (8.1–8.4): deduplicación `(Fuente, IdExterno)`, orden de clasificación, mes en `America/Panama`, `decimal(12,2)` |
| ⛔ | Nada consulta la base de forma periódica: TanStack Query sin `refetchOnWindowFocus` ni `refetchInterval` (7) |
| ⛔ | La web no guarda la sesión en `localStorage` (10.3) |
| ⛔ | La lógica nueva tiene pruebas, y las pruebas comprueban el comportamiento (no solo que no explote) |
| ⛔ | Los cálculos viven en `Controlalo.Core`, no en la app ni duplicados en la API o el MCP |
| ⚠️ | Código o abstracciones que nadie pidió; dependencias nuevas que sobran |
| ⚠️ | Decisiones no documentadas donde el PRD no decidía |

## Formato del informe

```
VEREDICTO: APROBADO | CAMBIOS
check.sh: verde | rojo (<paso que falla>)
Bloqueantes:
- archivo:línea — problema — PRD §x — arreglo
No bloqueantes:
- ...
```

## Errores comunes del revisor

- Aprobar porque "las pruebas pasan" sin haber leído la sección del PRD.
- Bloquear por estilo o preferencias: eso va como ⚠️, nunca como ⛔.
- Revisar solo el diff y no a quién llama el código cambiado.
- Pedir funcionalidades que están fuera de la v1 (PRD 5).
