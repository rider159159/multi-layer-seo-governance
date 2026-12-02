# Multi-Layer Technical SEO Governance (Agent Skill de Gobernanza SEO)

[English](./README.md) | [繁體中文](./README.zh-TW.md) | [简体中文](./README.zh-CN.md) | [日本語](./README.ja.md) | [한국어](./README.ko.md) | **Español** | [Français](./README.fr.md)

> Nota: La referencia autoritativa es la versión en inglés ([README.md](./README.md)); las traducciones pueden ir ocasionalmente por detrás.

> Un Agent Skill de Technical SEO para **sitios web SSR grandes, multi-equipo y multicapa (CDN / Gateway / Nginx + API Backend + Frontend SSR + CMS / Datos)**. Probado con Claude Code y diseñado para otras herramientas compatibles con el formato `SKILL.md`.

---

## ¿Por qué existe este Skill?

La mayoría de los skills públicos de SEO repiten listas básicas (longitud de títulos, meta tags, redacción), conocimiento que los modelos modernos ya dominan.

En organizaciones grandes con infraestructura multicapa y despliegues frecuentes, **la complejidad real del entorno hace que las señales SEO se desvíen o choquen entre capas con facilidad**:

1. **Deriva de URLs y redirecciones entre capas:** Cuando CDN, Gateway/Nginx, middleware SSR, enlaces SPA y sitemaps XML evolucionan en equipos distintos, un pequeño cambio provoca cadenas de redirecciones, uso de `302`/`307` en lugar de `301`/`308`, redirecciones que aterrizan en URLs no canónicas o conflictos entre el `canonical` HTML y la cabecera HTTP `Link`.
2. **Coexistencia con sistemas heredados y fronteras de enrutamiento:** En migraciones graduales (Strangler-Fig) o micro-frontends, un prefijo faltante envía rutas nuevas a un 404 del sitio antiguo, un prefijo demasiado amplio oculta archivos estáticos como sitemaps, o Edge y la app duplican redirecciones sin plan de retiro.
3. **Reversión accidental de decisiones acordadas entre equipos:** Las recomendaciones genéricas de buscadores a menudo compiten con requisitos de producto/SEO o reglas de seguridad/infra (políticas de Referer, detección de bots, límites WAF). Sin bloqueo de decisiones y un proceso formal de reemplazo (*supersede*), "correcciones" bien intencionadas revierten acuerdos previos una y otra vez.
4. **Regresiones críticas en códigos de estado, caché y crawl budget:** Mapear todos los `4xx` del backend (incluidos `401`/`403`/`408`/`429`) a `404`, filtrar `noindex`/`none` o `X-Robots-Tag` en un despliegue, cachear páginas de error en CDN, devolver `429` a rastreadores verificados o indexar combinaciones infinitas de búsqueda daña el tráfico orgánico mucho más que un meta tag incompleto.
5. **Auditorías mal asignadas y puntos ciegos del navegador:** Las auditorías externas suelen asignar problemas de `edge`, `be` o `data` al equipo de frontend; además, inspeccionar con DevTools muestra el DOM hidratado y oculta códigos HTTP reales, cabeceras (`Link`, `X-Robots-Tag`, `Retry-After`), cadenas de redirección y el HTML SSR original.

Este skill codifica **gobernanza de propiedad en 4 capas, verificación de impacto previa al cambio, bloqueo de decisiones entre equipos, triaje de auditorías externas con 4 compuertas y un script de verificación sin dependencias con suite de pruebas**.

---

## Módulos principales

1. **Taxonomía unificada de 4 capas (`edge` / `be` / `fe` / `data`):** Identifica qué capa produce cada señal antes de editar. Por defecto se redacta un *handoff* al equipo propietario; un parche temporal en otra capa solo se permite si documenta propietario permanente, ticket y condición de retiro.
2. **Integridad de URLs, Canonical, Redirecciones y Migraciones:** Verifica primero qué está indexado en realidad (GSC / `site:`), garantiza una única fuente de `canonical` (`canonical -> 200 -> self-canonical`, consistente literalmente tras normalización), exige redirecciones permanentes (`301`/`308`) de 1 salto directo al canonical (salvo la subida a HTTPS en el mismo host que exige HSTS preload) y sincroniza 9 superficies acopladas (canonical, redirecciones, enlaces SPA, `localStorage`, URLs de backend, sitemaps, prefijos de gateway, `robots.txt` y URLs de analítica/E2E).
3. **Riesgos multicapa de rastreo, caché y rate limiting:** Cubre contradicciones `robots.txt` (`edge`) vs. `noindex` (`fe`), bloqueo de JS/CSS necesarios para renderizado, desafíos WAF con HTTP 200, `429` en bots verificados, caché CDN de errores/`Vary` y reglas `noindex` para búsquedas con texto libre del usuario.
4. **Seguridad en despliegues y disciplina de códigos HTTP:** Separa tres casos: recursos inexistentes confirmados (`404`/`410`, o IDs malformados en páginas públicas → `404`, con pantalla vacía sin metadatos del home ni valores a medio construir); límites o autenticación propios del visitante (se mantienen `401`/`403`/`429` con sus cabeceras, nunca un `503`); y fallos de las dependencias del propio servicio SSR ante una petición válida (`408`/`5xx`/timeouts o `401`/`403`/`429` internos → `503` + `Retry-After` a corto plazo cuando no se puede cargar el contenido principal, `200` sin el módulo cuando solo falla uno secundario).
5. **Bloqueo de decisiones, *Supersede* y trazabilidad:** Nunca revierte silenciosamente compromisos documentados; formaliza cambios mediante confirmación del dueño anterior y exige indicar solicitante y fundamento en el PR/MR de cada cambio visible para los rastreadores.
6. **Triaje de auditorías externas con 4 compuertas:** Revisa ramas/MRs pendientes antes de duplicar trabajo, aplica muestreo estratificado (entidad rica + escasa + ID inválido), verifica HTTP/SSR crudo, fija referencias de código como `file:line @ commit` (`unlocated` en vez de adivinar) y separa fallos de plantilla de cobertura de datos (`M/N`).

---

## Estructura

```text
multi-layer-seo-governance/
├── SKILL.md                               # Protocolo principal de gobernanza multicapa
├── README.md                              # English
├── README.zh-TW.md                        # 繁體中文
├── README.zh-CN.md                        # 简体中文
├── README.ja.md                           # 日本語
├── README.ko.md                           # 한국어
├── README.es.md                           # Español (este archivo)
├── README.fr.md                           # Français
├── LICENSE                                # MIT License
├── references/
│   ├── ownership-map.template.md          # Plantilla de propiedad en 4 capas, decisiones y parches temporales
│   └── audit-triage.md                    # Flujo de triaje y atribución de auditorías SEO en 4 etapas
└── scripts/
    ├── check-seo-url.mjs                  # Verificador HTTP/SSR en Node.js 18+ sin dependencias
    └── check-seo-url.test.mjs             # Suite de regresión con node:test
```

---

## Instalación rápida (5 minutos)

### 1. Copia el skill en el directorio de skills de tu agente
- **Claude Code (proyecto):** `.claude/skills/multi-layer-seo-governance/`
- **Claude Code (usuario):** `~/.claude/skills/multi-layer-seo-governance/`
- **Otras herramientas compatibles con `SKILL.md`:** colócalo en su carpeta de skills.

> Si tu repositorio ya tiene un skill de SEO específico del proyecto, ese tiene prioridad; este skill complementa las brechas de gobernanza multicapa.

### 2. Crea el mapa de propiedad de tu proyecto
Copia `references/ownership-map.template.md` en tu repositorio (p. ej. `.claude/skills/seo/ownership-map.md`) y completa responsables, decisiones bloqueadas, parches temporales y configuración de staging.

### 3. Verifica los cambios desde la perspectiva del rastreador

```bash
# Servidor local (usa --expect 404 / --expect 503 antes de URLs distintas de 200)
node scripts/check-seo-url.mjs '/products/12345/' --expect 404 '/products/missing' --expect 503 '/search?bad=1'

# Staging con cabecera bypass obligatoria + verificación de origen canonical de producción
BASE_URL=https://staging.example.com \
ALLOWED_HOSTS='staging.example.com!bypass' \
DENY_HOSTS='www.example.com' \
CANONICAL_ORIGIN='https://www.example.com' \
BYPASS_HEADER_NAME='x-crawl-test-bypass' \
BYPASS_HEADER_VALUE="$BYPASS_KEY" \
EXPECT_INDEXABLE=1 \
node scripts/check-seo-url.mjs '/products/12345/'

# Ejecutar suite de pruebas de regresión
node --test scripts/check-seo-url.test.mjs
```

Lo que verifica automáticamente `check-seo-url.mjs` (cero dependencias, Node.js 18+):
- Saltos de redirección (los saltos extra son avisos; `STRICT_REDIRECT_HOPS=1` los convierte en fallo), permanentes (`301`/`308`) vs. temporales (`302`/`303`/`307`), protección contra bucles y comprobación de que la redirección aterrice en el canonical
- Estado HTTP final, TTFB (`ms`) y timeout por petición (`AbortSignal.timeout`)
- Validaciones `--expect 404` / `--expect 503` (la fuga de `og:url` del home en 4xx es fallo; JSON-LD `Organization`/`WebSite` en 4xx y un `503` sin `Retry-After` son avisos)
- `<link rel="canonical">` y `<title>` limitados a `<head>` (ignorando `<title>` de SVG en `<body>` o canonicals fuera de `<head>`), conflictos HTML vs. cabecera HTTP `Link`, verificación de `CANONICAL_ORIGIN` (estricta en canonical/`og:url`; detección de fugas de entorno en JSON-LD `url`), bucles canonical↔redirección y señal secundaria `rel="next"` (Google ya no usa `rel="next"`, conservado para otros motores)
- Análisis exacto de directivas en `<meta name="robots">`, `<meta name="googlebot">` y `X-Robots-Tag` (detecta `noindex` y `none` sin marcar en falso `max-image-preview:none`; falla con `EXPECT_INDEXABLE=1`)
- Meta description duplicado, conteo de `H1` (excluyendo comentarios y `<template>`) y validación de JSON-LD + alertas de `"null"`/`"undefined"`/`"Invalid Date"` y `dateModified` futuro
- Protecciones de seguridad: solo `localhost` por defecto, cabeceras bypass enviadas **únicamente** a hosts `!bypass`/`REQUIRE_BYPASS_HOSTS` (nunca a `DENY_HOSTS`), bloqueo de producción vía `DENY_HOSTS` (solo una muestra pequeña y aprobada con `ALLOW_PRODUCTION_SAMPLE=<n>`, máximo 10 URLs y siempre con pausa), rechazo de User-Agents de rastreadores en hosts remotos (un staging propio puede habilitarse con `ALLOW_CRAWLER_UA_HOSTS`), pausa entre peticiones no locales y aborto inmediato ante `HONEYPOT_MARKER`, cabeceras de desafío WAF o `403`/`429` inesperados

---

## Licencia

[MIT](./LICENSE)
