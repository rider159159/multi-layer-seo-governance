# Multi-Layer Technical SEO Governance (Agent Skill de Gouvernance SEO)

[English](./README.md) | [繁體中文](./README.zh-TW.md) | [简体中文](./README.zh-CN.md) | [日本語](./README.ja.md) | [한국어](./README.ko.md) | [Español](./README.es.md) | **Français**

> Note : la version anglaise ([README.md](./README.md)) fait foi ; les traductions peuvent occasionnellement accuser un léger retard.

> Un Agent Skill de Technical SEO conçu pour les **sites SSR de grande envergure, multi-équipes et multicouches (CDN / Gateway / Nginx + API Backend + Frontend SSR + CMS / Données)**. Testé avec Claude Code et conçu pour tout outil compatible avec le format `SKILL.md`.

---

## Pourquoi ce Skill existe-t-il ?

La plupart des skills SEO publics se concentrent sur les bases (longueur des balises title, rédaction des meta descriptions), que les agents de code modernes connaissent déjà.

Dans une grande organisation aux infrastructures stratifiées et aux mises en production fréquentes, **la complexité réelle du système provoque naturellement des dérives et des conflits entre couches** :

1. **Dérive des URL et redirections entre couches :** Lorsque CDN, Gateway/Nginx, middleware SSR, liens SPA et sitemaps XML évoluent indépendamment, un changement mineur crée rapidement des chaînes de redirections, des `302`/`307` au lieu de `301`/`308`, des redirections aboutissant sur une URL non canonique, ou un conflit entre le `canonical` HTML et l'en-tête HTTP `Link`.
2. **Cohabitation avec un existant (legacy) et frontières de routage :** Lors d'une migration progressive (Strangler-Fig) ou d'un découpage micro-frontend, un préfixe oublié renvoie les nouvelles pages vers une 404 du site historique, une expression régulière trop large masque un sitemap statique, ou Edge et l'application empilent des redirections redondantes sans plan de retrait.
3. **Annulation involontaire d'arbitrages inter-équipes :** Les recommandations génériques des moteurs de recherche entrent souvent en tension avec des spécifications produit/SEO ou des contraintes sécurité/infra (politique Referer, détection de bots, rate-limiting WAF). Sans verrouillage formel des décisions (*Decision Lock*) ni procédure de remplacement (*supersede*), des « corrections » bien intentionnées défont sans cesse des choix validés.
4. **Régressions critiques sur les codes HTTP, le cache et le crawl budget :** Convertir tous les `4xx` backend (y compris `401`/`403`/`408`/`429`) en `404`, laisser fuiter `noindex`/`none` ou `X-Robots-Tag` lors d'un déploiement, mettre en cache une page d'erreur sur le CDN, renvoyer `429` aux robots légitimes ou exposer des requêtes de recherche arbitraires en `200` pénalise bien plus le trafic organique qu'une simple balise meta.
5. **Audits mal attribués et angle mort du navigateur :** Les audits SEO externes imputent souvent au frontend des problèmes relevant de `edge`, `be` ou `data` ; de plus, les DevTools affichent le DOM hydraté et masquent les codes HTTP bruts, les en-têtes (`Link`, `X-Robots-Tag`, `Retry-After`), les chaînes de redirection et le HTML SSR initial.

Ce skill formalise **la gouvernance en 4 couches, l'analyse d'impact avant modification, le verrouillage des décisions inter-équipes, le triage d'audits externes en 4 points de contrôle et un script de vérification sans dépendance accompagné de ses tests**.

---

## Modules principaux

1. **Taxonomie unifiée en 4 couches (`edge` / `be` / `fe` / `data`) :** Identifier la couche productrice avant d'éditer. Par défaut, rédiger une demande de relais inter-équipe ; un contournement temporaire dans une autre couche n'est autorisé qu'avec un propriétaire définitif, un ticket et une condition de suppression documentés.
2. **Intégrité des URL, Canonical, Redirections et Migrations :** Vérifier d'abord l'indexation réelle (GSC / `site:`), imposer une source unique de `canonical` (`canonical -> 200 -> self-canonical`, cohérent mot pour mot après normalisation), exiger une redirection permanente (`301`/`308`) en 1 saut direct vers le canonical (hors mise à niveau HTTPS sur le même hôte imposée par HSTS preload) et synchroniser 9 surfaces couplées (canonical, redirections, liens SPA, `localStorage`, URL backend, sitemaps, préfixes gateway, `robots.txt` et URL analytics/E2E).
3. **Risques inter-couches d'exploration, de cache et de limitation :** Contrôler la contradiction `robots.txt` (`edge`) vs `noindex` (`fe`), le blocage d'actifs JS/CSS de rendu, les challenges WAF en HTTP 200, les `429` sur bots vérifiés, la mise en cache CDN d'erreurs/`Vary` et les règles `noindex` sur les pages de recherche alimentées par saisie utilisateur.
4. **Sécurité de mise en production et discipline des statuts HTTP :** Distinguer trois cas : ressources absentes confirmées (`404`/`410`, ou identifiants mal formés sur une page publique → `404`, avec un écran vide sans métadonnées de la page d'accueil ni valeurs incomplètes) ; authentification ou limitation propres au visiteur (conserver `401`/`403`/`429` et leurs en-têtes, jamais un `503`) ; pannes des dépendances du service SSR lui-même sur une requête valide (`408`/`5xx`/timeouts ou `401`/`403`/`429` internes → `503` + `Retry-After` à court terme lorsque le contenu principal ne peut pas être chargé, `200` sans le module lorsque seul un module secondaire échoue).
5. **Verrouillage des décisions, *Supersede* et traçabilité :** Ne jamais annuler silencieusement un arbitrage verrouillé ; suivre une procédure *supersede* explicite lors d'un changement de spécification et consigner le demandeur ainsi que la justification dans la PR/MR de chaque changement visible par les robots.
6. **Triage d'audit externe et 4 portes de vérification :** Vérifier d'abord les branches/MR non fusionnées, pratiquer un échantillonnage stratifié (entité riche + pauvre + ID invalide), inspecter le HTTP/SSR brut, référencer le code en `file:line @ commit` (`unlocated` plutôt que deviner) et distinguer défaut de gabarit et couverture de données (`M/N`).

---

## Structure

```text
multi-layer-seo-governance/
├── SKILL.md                               # Protocole principal de gouvernance multicouche
├── README.md                              # English
├── README.zh-TW.md                        # 繁體中文
├── README.zh-CN.md                        # 简体中文
├── README.ja.md                           # 日本語
├── README.ko.md                           # 한국어
├── README.es.md                           # Español
├── README.fr.md                           # Français (ce fichier)
├── LICENSE                                # MIT License
├── references/
│   ├── ownership-map.template.md          # Modèle de carte des responsabilités, décisions et correctifs temporaires
│   └── audit-triage.md                    # Procédure de triage et d'attribution d'audits SEO en 4 étapes
└── scripts/
    ├── check-seo-url.mjs                  # Vérificateur HTTP/SSR Node.js 18+ sans dépendance
    └── check-seo-url.test.mjs             # Suite de tests de non-régression node:test
```

---

## Prise en main (5 minutes)

### 1. Installer le skill dans le répertoire de votre agent
- **Claude Code (projet) :** `.claude/skills/multi-layer-seo-governance/`
- **Claude Code (utilisateur) :** `~/.claude/skills/multi-layer-seo-governance/`
- **Autres outils compatibles `SKILL.md` :** placer dans le dossier skills configuré.

> Si votre dépôt possède déjà un skill SEO spécifique au projet, celui-ci fait foi ; ce skill vient uniquement combler les angles morts inter-couches.

### 2. Instancier la carte des responsabilités du projet
Copiez `references/ownership-map.template.md` dans votre dépôt (par ex. `.claude/skills/seo/ownership-map.md`) et renseignez les propriétaires par couche, les décisions verrouillées, les correctifs temporaires et les paramètres de staging.

### 3. Vérifier les modifications du point de vue du robot

```bash
# Serveur local (préfixer les URL non-200 avec --expect 404 ou --expect 503)
node scripts/check-seo-url.mjs '/products/12345/' --expect 404 '/products/missing' --expect 503 '/search?bad=1'

# Staging avec en-tête bypass obligatoire + vérification de l'origine canonique de prod
BASE_URL=https://staging.example.com \
ALLOWED_HOSTS='staging.example.com!bypass' \
DENY_HOSTS='www.example.com' \
CANONICAL_ORIGIN='https://www.example.com' \
BYPASS_HEADER_NAME='x-crawl-test-bypass' \
BYPASS_HEADER_VALUE="$BYPASS_KEY" \
EXPECT_INDEXABLE=1 \
node scripts/check-seo-url.mjs '/products/12345/'

# Lancer la suite de tests intégrée
node --test scripts/check-seo-url.test.mjs
```

Ce que vérifie automatiquement `check-seo-url.mjs` (zéro dépendance, Node.js 18+) :
- Nombre de sauts (les sauts supplémentaires sont des avertissements ; `STRICT_REDIRECT_HOPS=1` les fait échouer), redirections permanentes (`301`/`308`) vs temporaires (`302`/`303`/`307`), protection anti-boucle et vérification que la redirection aboutit directement sur l'URL canonique
- Code HTTP final, TTFB (`ms`) et timeout par requête (`AbortSignal.timeout`)
- Assertions `--expect 404` / `--expect 503` (fuite `og:url` d'accueil en 4xx = échec ; JSON-LD `Organization`/`WebSite` en 4xx et `503` sans `Retry-After` = avertissements)
- `<link rel="canonical">` et `<title>` limités à `<head>` (ignorant les `<title>` SVG dans `<body>` ou les canonicals hors `<head>`), conflits HTML vs en-tête HTTP `Link`, vérification de `CANONICAL_ORIGIN` (stricte sur canonical/`og:url` ; détection de fuite d'origine d'environnement sur JSON-LD `url`), boucles canonical↔redirection et signal secondaire `rel="next"` (Google n'utilise plus `rel="next"`, conservé pour les autres moteurs)
- Analyse exacte des directives dans `<meta name="robots">`, `<meta name="googlebot">` et `X-Robots-Tag` (détecte `noindex` et `none` sans faux positif sur `max-image-preview:none` ; erreur stricte avec `EXPECT_INDEXABLE=1`)
- Doublons meta description, nombre de `H1` (hors commentaires et `<template>`), syntaxe JSON-LD + alertes `"null"`/`"undefined"`/`"Invalid Date"` et `dateModified` dans le futur
- Garde-fous de sécurité : `localhost` uniquement par défaut, en-tête bypass envoyé **uniquement** aux hôtes `!bypass`/`REQUIRE_BYPASS_HOSTS` (jamais à `DENY_HOSTS`), blocage de la prod via `DENY_HOSTS` (dérogation limitée à un petit échantillon approuvé via `ALLOW_PRODUCTION_SAMPLE=<n>`, 10 URL maximum, toujours temporisé), refus des User-Agents de robots hors local (un staging que vous contrôlez peut être autorisé via `ALLOW_CRAWLER_UA_HOSTS`), temporisation non locale et arrêt immédiat sur `HONEYPOT_MARKER`, en-tête de challenge WAF ou `403`/`429` inattendu

---

## Licence

[MIT](./LICENSE)
