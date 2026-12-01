# onion-architecture — References

Sources behind every rule in [SKILL.md](SKILL.md). Each entry gives what we took from it and which section (§) it backs.
All links were fetched and checked on **2026-12-01**. Quotes are verbatim.

## A. Primary sources

1. **Jeffrey Palermo — The Onion Architecture: part 1** (2008-07-29) — https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/
   "all code can depend on layers more central, but code cannot depend on layers further out from the core"; "Only the interface is in the application core" (repositories); "The database is not the center. It is external." **Backs: §1, §2, §4, §6**
2. **Palermo — part 2** (2008-07-30) — https://jeffreypalermo.com/2008/07/the-onion-architecture-part-2/
   "The controller only depends on interfaces, which are defined in the application core"; the IoC container supplies the implementations. **Backs: §4, §7, §8**
3. **Palermo — part 3** (2008-08-04) — https://jeffreypalermo.com/2008/08/the-onion-architecture-part-3/
   The four tenets: "Inner layers define interfaces. Outer layers implement interfaces"; "All application core code can be compiled and run separate from infrastructure"; "any outer layer can directly call any inner layer"; tests sit at the outskirts. **Backs: §1, §3, §4, §11**
4. **Palermo — part 4: After Four Years** (2013-08-19) — https://jeffreypalermo.com/2013/08/onion-architecture-part-4-after-four-years/
   The core "does not accept dependencies on less stable code"; works "just fine without" a DI framework. Supports our hand-written container. **Backs: §1, §8**
5. **Robert C. Martin — The Clean Architecture** (2012-08-13) — https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html
   "source code dependencies can only point inwards"; "The database is a detail"; data crossing boundaries is simple structs, not "Entities or Database rows"; business rules testable without UI or DB. **Backs: §1, §6, §11**
6. **Alistair Cockburn — Hexagonal (Ports & Adapters) Architecture** (2005) — https://alistair.cockburn.us/hexagonal-architecture/
   "Create your application to work without either a UI or a database"; a port per external actor, an adapter per technology; an in-memory/mock adapter on the secondary port for tests. **Backs: §4, §11**
7. **Martin Fowler (PoEAA) — Repository** — https://martinfowler.com/eaaCatalog/repository.html
   "Mediates between the domain and data mapping layers using a collection-like interface"; "one-way dependency between the domain and data mapping layers". **Backs: §6**
8. **Martin Fowler (PoEAA) — Service Layer** — https://martinfowler.com/eaaCatalog/serviceLayer.html
   "Defines an application's boundary with a layer of services"; it controls transactions and coordinates responses; without it, every interface duplicates the logic. **Backs: §5**

## B. Synthesis and comparison

9. **Herberto Graça — Onion Architecture** (2017) — https://herbertograca.com/2017/09/21/onion-architecture/
   "Inner layers do not know about outer layers"; outer layers may call any inner layer directly (no pass-through proxies). **Backs: §1, §7**
10. **Herberto Graça — DDD, Hexagonal, Onion, Clean, CQRS… How I put it all together** (2017) — https://herbertograca.com/2017/11/16/explicit-architecture-01-ddd-hexagonal-onion-clean-cqrs-how-i-put-it-all-together/
    "the Ports (Interfaces) belong inside the business logic, while the adapters belong outside"; driving vs driven adapters; application services load via repositories → call domain → save. **Backs: §2, §4, §5**
11. **Milan Jovanović — Clean vs Onion vs Hexagonal** (2026) — https://milanjovanovic.tech/blog/clean-architecture-vs-onion-vs-hexagonal
    "All three rely on the Dependency Rule"; Onion rings: Domain Model, Domain Services, Application Services, Infrastructure; "apply the dependency rule inside a single project using folders and architecture tests". **Backs: §2, §12**
12. **Thoughtworks (Rahul Garg) — Demystifying software architecture patterns** (2022) — https://www.thoughtworks.com/insights/blog/architecture/demystify-software-architecture-patterns
    "The core domain should not be affected with infrastructure"; domain services as contracts for repositories. **Backs: §1, §3**
13. **Allegro Tech (Tomasz Tarczyński) — Onion Architecture** (2023) — https://blog.allegro.tech/2023/02/onion-architecture.html
    HTTP controllers, listeners and DB adapters all go to infrastructure; module boundaries make reversed dependencies impossible; fake/noop implementations for tests. **Backs: §2, §11, §12**

## C. TypeScript / Node practice

14. **Khalil Stemmler — Application Layer Use Cases** (2019) — https://khalilstemmler.com/articles/enterprise-typescript-nodejs/application-layer-use-cases/
    "Use cases are agnostic to how we hook them up"; repositories injected through the constructor. **Backs: §5, §8**
15. **Khalil Stemmler — DTOs, Mappers & the Repository Pattern** (2019) — https://khalilstemmler.com/articles/typescript-domain-driven-design/repository-dto-mapper
    "Repositories are Facades to persistence technologies"; a mapper owns row ↔ domain ↔ DTO transforms; "Our DTO is a data contract". Code uses Sequelize; we apply the idea to Drizzle. **Backs: §6**
16. **Khalil Stemmler — DDD vs Clean Architecture concepts** — https://khalilstemmler.com/articles/software-design-architecture/domain-driven-design-vs-clean-architecture/
    Use cases ≈ application services; they "Contain no domain-specific business logic". **Backs: §3, §5**
17. **Sairyss — Domain-Driven Hexagon** — https://github.com/Sairyss/domain-driven-hexagon
    "One service per use case is considered a good practice"; "Application Core shouldn't depend on frameworks or access external resources directly"; offered as "a recommendation, not a rule". **Backs: §5, §10**
18. **Remo H. Jansen — Onion Architecture in Node.js with TypeScript & InversifyJS** (2018) — https://dev.to/remojansen/implementing-the-onion-architecture-in-nodejs-with-typescript-and-inversifyjs-10ad
    "dependency inversion and dependency injection are NOT the same thing"; repositories use data mappers. **Backs: §4, §8**
19. **marcoturi — fastify-boilerplate** (Fastify 5) — https://github.com/marcoturi/fastify-boilerplate
    "Route/Resolver → Handler → (Service) → Domain + Repository"; repositories hold "All SQL"; domain "never calls repositories… or does any I/O"; dependency-cruiser checks layers in CI; simple CRUD may go handler → repository. **Backs: §5, §6, §7, §12**

## D. Stack docs

20. **Fastify — Encapsulation** — https://fastify.dev/docs/latest/Reference/Encapsulation/
    The encapsulation context governs which decorators, hooks and plugins a route sees; `fastify-plugin` breaks it on purpose. **Backs: §7, §8**
21. **Fastify — Plugins Guide** — https://fastify.dev/docs/latest/Guides/Plugins-Guide/
    "`register` creates a new Fastify context"; decorators are available only after `ready()`. **Backs: §7, §8**
22. **Fastify — Decorators** — https://fastify.dev/docs/latest/Reference/Decorators/
    Decorate synchronously; `decorateRequest` with reference types is an error, so use hooks for per-request objects. **Backs: §8**
23. **Drizzle — Transactions** — https://orm.drizzle.team/docs/transactions
    `db.transaction(async (tx) => …)`; use `tx`, not `db`, inside it; nested savepoints; `tx.rollback()`. **Backs: §5, §6**
24. **Drizzle — Goodies (type API)** — https://orm.drizzle.team/docs/goodies
    `typeof table.$inferSelect` / `$inferInsert`; `drizzle.mock()` for typed DB in tests. **Backs: §6, §11**
25. **Zod** — https://zod.dev/
    Parse untrusted input into typed values. The site now documents Zod 4; this repo is on Zod 3, so check API names against v3. **Backs: §7**

## E. Enforcement

26. **dependency-cruiser — rules reference** — https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md
    `forbidden` rules with `from`/`to` path regexes; group matching (`$1`) to keep sibling modules apart; `reachable` for transitive rules. **Backs: §12**
27. **ArchUnitTS** — https://github.com/LukasNiessen/ArchUnitTS
    Architecture rules as tests (`…inFolder('src/presentation/**').shouldNot().dependOnFiles()…`); fails rules that match zero files. **Backs: §12**

## Where sources disagree (and what we chose)

| Topic | Positions | Our rule |
|---|---|---|
| Can an outer layer skip a ring? | Palermo, Graça, Allegro: yes, any outer layer may call any inner one. Strict layered: only the next one down. | Routes may use domain helpers/contracts directly, but **data access always goes route → service → repository** (§7). |
| Must every endpoint have a service? | Stemmler, Sairyss: one use case per service method. marcoturi: simple CRUD may go handler → repository. | Every route calls a service; a thin pass-through service method is fine (§5). Routes never touch Drizzle. |
| Domain entities vs plain types | DDD (Stemmler, Sairyss): rich entities + mappers. Martin: simple structs cross boundaries. | Plain TS/Zod contract types from `@devdigest/shared` + pure functions; no entity classes (§3, §6). |
| DI framework | Jansen: InversifyJS. Palermo part 4: not needed. | Keep the hand-written `Container`; new code takes narrow dependencies (§8). |

## Dropped

None. All 27 links were verified.
