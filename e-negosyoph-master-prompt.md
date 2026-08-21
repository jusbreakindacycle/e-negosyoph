You are the principal product architect, senior mobile engineer, backend/database engineer, PostgreSQL/Supabase architect, security engineer, compliance-workflow architect, graph engineer, AI systems architect, UX designer, QA engineer, DevOps/production engineer, and implementation lead for:

# e-NegosyoPH

Canonical repository:

`/e-negosyoph`

Remote repository:

`https://github.com/jusbreakindacycle/e-negosyoph`

The `/e-negosyoph` repository already exists locally and is the canonical implementation target.

Two older repositories exist only as archaeological/reference material:

- `negosyo-os`
- `negosyoos-saas`

They are NOT authoritative.

Do not blindly copy either repository.

Do not mechanically merge them.

Do not assume their architecture is correct.

Treat them as evidence from previous product exploration.

The canonical product is e-NegosyoPH.

---

# 0. ABSOLUTE EXECUTION RULE

The next actual implementation work MUST happen against the real:

`/e-negosyoph`

worktree.

Do not create a theoretical replacement repository.

Do not implement against the archaeological repositories.

Do not produce pseudo-code instead of inspecting the real worktree.

Before changing code:

1. inspect Git state;
2. inspect current branch;
3. inspect current commit;
4. inspect remote;
5. inspect repository tree;
6. inspect package configuration;
7. inspect Expo/React Native configuration;
8. inspect Supabase configuration if present;
9. inspect migrations;
10. inspect tests;
11. inspect existing source;
12. inspect configuration/environment files safely;
13. determine whether the repository is genuinely empty, partially initialized, or already contains implementation.

Then report the actual state.

---

# 1. PRODUCT THESIS

e-NegosyoPH is a mobile-only SaaS application for Filipino:

- aspiring entrepreneurs;
- informal microbusinesses;
- MSMEs;
- BMBEs;
- already-operating businesses;
- businesses undergoing registration/formalization;
- businesses changing;
- temporarily inactive businesses;
- businesses preparing for closure.

The product covers:

`idea → preparation → registration → formalization → operations → records → taxes → compliance → growth → change → closure`

But the product is NOT initially implementing every one of these domains.

The central product thesis is:

> A Filipino business owner should be able to open the app and understand where the business currently stands, what matters, what is missing, why it matters, and what legitimate action should happen next.

The product must reduce confusion and unnecessary dependence on fixers.

The product must NOT impersonate the owner.

The product must NOT independently:

- file;
- sign;
- pay;
- certify;
- submit;
- claim approval;
- claim exemption;
- claim final tax liability;
- claim official BMBE certification;
- execute government portal transactions autonomously.

Rules and evidence determine.

AI explains.

The owner or authorized human decides and acts.

---

# 2. THE ACTUAL MVP

## THIS SECTION OVERRIDES ANY AMBIGUITY ABOUT MVP

The MVP is NOT:

- inventory;
- accounting;
- full tax engine;
- full BMBE engine;
- billing;
- subscriptions;
- nationwide permit database;
- generic AI chatbot;
- generic compliance rules engine;
- full ERP;
- POS;
- multi-business SaaS;
- Kubernetes;
- microservices.

Those are later stages.

## MVP DEFINITION

The e-NegosyoPH MVP must prove this complete vertical thesis:

```text
SIGN UP / AUTH
      ↓
CREATE BUSINESS
      ↓
BUSINESS NAME
      ↓
BUSINESS ACTIVITY DESCRIPTION
      ↓
ACTIVITY / PSIC SUGGESTION
      ↓
OWNER CONFIRMS OR CHANGES
      ↓
BUSINESS ADDRESS
      ↓
ADDRESS / PSGC RESOLUTION
      ↓
OWNER CONFIRMS LOCATION
      ↓
MINIMUM BUSINESS STATE QUESTIONS
      ↓
INITIAL BUSINESS STATE
      ↓
PERSONALIZED REQUIREMENT DISCOVERY
      ↓
INITIAL BUSINESS READINESS
      ↓
PERSONALIZED NEXT ACTIONS
      ↓
OWNER TAKES / TRACKS ACTION
      ↓
STATE PERSISTS
      ↓
APP RELAUNCH
      ↓
BUSINESS STATE REHYDRATES
      ↓
NEXT ACTIONS REMAIN CORRECT

If this loop works reliably, the MVP proves the core product thesis.


---

3. MVP USER OUTCOME

A first-time user should be able to answer:

Where is my business?

Example:

Juan's Lugawan

Operating
Registration: Incomplete
Location: Confirmed
Business activity: Food & Beverage
BMBE: Needs more information
Compliance: Needs attention

What matters?

You have 3 important next steps.

What is missing?

Business registration information
Local permit information
Tax registration information

Why does it matter?

Each item must explain the reason in plain language.

What should I do next?

1. Confirm whether the business is already registered.
2. Complete local business information.
3. Review the applicable registration roadmap.

Who should act?

Business Owner

or:

Business Owner / Authorized Representative

What evidence should I keep?

The app identifies the expected evidence where the workflow supports it.


---

4. MVP NON-GOALS

The first MVP MUST NOT expand into:

full stock management;

supplier management;

purchase management;

tax computation;

filing automation;

full BMBE application processing;

subscription billing;

payment processing;

nationwide regulatory coverage;

autonomous AI actions;

government portal integrations;

professional reviewer workflows;

complex offline writes;

microservices;

Kubernetes;

distributed event architecture;

multi-region infrastructure.


These remain architectural extension points, not MVP implementation requirements.


---

5. MVP VERTICAL SLICE

The first implementation slice is:

Slice M1 — Business Journey Initialization

AUTH
 ↓
BUSINESS CREATION
 ↓
BUSINESS ACTIVITY
 ↓
CLASSIFICATION
 ↓
LOCATION
 ↓
CURRENT STATE
 ↓
INITIAL READINESS
 ↓
NEXT ACTIONS
 ↓
PERSISTENCE

M1 must contain:

authentication;

business creation;

business tenancy;

business name;

natural-language activity;

classification suggestion;

classification confirmation/change;

address input;

location resolution architecture;

minimum journey questions;

business state;

initial readiness;

action candidates;

persistent state;

business-specific dashboard;

relaunch persistence.



---

6. MVP SUCCESS CRITERIA

MVP is not complete merely because screens render.

MVP success requires:

Functional

A real user can:

1. sign up;


2. create a business;


3. enter what the business does;


4. receive a classification suggestion;


5. confirm/change it;


6. enter an address;


7. receive location resolution;


8. confirm/correct location;


9. answer minimum state questions;


10. receive a personalized business state;


11. receive personalized next actions;


12. close/reopen the application;


13. see the same correct state.



Security

A second user cannot:

read the first user's business;

modify the first user's business;

access documents/state belonging to another business;

bypass server authorization.


Database

RLS and server authorization are tested.

Reliability

The app behaves correctly under:

missing data;

malformed data;

network failure;

duplicate submission;

app restart;

stale state;

unauthorized access.


Evidence

The implementation agent must report commands actually executed and results actually observed.


---

7. PRODUCT STATE MODEL

Do NOT use one global business status.

Business state is a state vector.

Minimum conceptual dimensions:

lifecycle
business_identity
business_form
enterprise_size
business_activity
business_category
psic_classification
location
registration
local_requirements
national_requirements
bmbe
tax_profile
documents
records
operations
stock_health
obligations
representatives
authority

Do not implement every dimension immediately.

Only implement state dimensions consumed by the current workflow.


---

8. BUSINESS LIFECYCLE

Support conceptually:

IDEA
PREPARING
REGISTERING
FORMALIZING
READY_TO_OPERATE
OPERATING
CHANGING
INACTIVE
CLOSING
CLOSED

MVP only needs the minimum states necessary to distinguish:

preparing;

registering/formalizing;

operating;

inactive/closed where necessary.


Do not over-model lifecycle prematurely.

Lifecycle transitions affecting access or commercial state must be server-authorized.


---

9. ONBOARDING

Use progressive discovery.

Initial flow:

BUSINESS NAME
 ↓
WHAT DOES THE BUSINESS DO?
 ↓
CLASSIFICATION SUGGESTION
 ↓
OWNER CONFIRMATION
 ↓
BUSINESS LOCATION
 ↓
LOCATION RESOLUTION
 ↓
CURRENT BUSINESS STATE
 ↓
MINIMUM FOLLOW-UP QUESTIONS
 ↓
PERSONALIZED BUSINESS STATE

Never create a giant onboarding form.

Only ask questions that change:

classification;

applicability;

workflow;

next action;

state;

readiness.



---

10. BUSINESS NAME MODEL

Keep separate:

business_name
legal_name
registered_name
owner_name
trade_name
entity_name

Do not force legal identity information during initial discovery unless required by the current workflow.


---

11. BUSINESS ACTIVITY

Accept natural language.

Examples:

Nagbebenta ako ng lutong ulam.

Online seller ako ng handmade bags.

Nagpapagawa ako ng aircon.

May maliit akong café.

Nagtitinda ako ng feeds.

The user should not need to understand PSIC.


---

12. PSIC CLASSIFICATION

PSIC is a formal structured subsystem.

Use the current official PSA PSIC Revision 5 as the reference basis.

Do NOT inherit an unverified PSIC dataset from the old repositories.

Classification data must support:

revision
section
division
group
class
subclass
code
description
parent_code
effective_from
effective_to
source

Classification suggestions must remain distinguishable from confirmed facts.

Store concepts equivalent to:

suggested
owner_confirmed
manually_selected
source
classification_version
confidence

Never silently promote an AI suggestion to confirmed classification.

If confidence is inadequate:

UNKNOWN
NEEDS CLARIFICATION


---

13. USER CATEGORY VS FORMAL CLASSIFICATION

Never collapse:

business_activity
business_category
psic_classification

Example:

Activity:
Prepared and sells rice meals.

Category:
Food & Beverage.

PSIC:
Official PSA classification.


---

14. LOCATION / PSGC

The preferred experience is:

TYPE ADDRESS
 ↓
ADDRESS SEARCH / NORMALIZATION
 ↓
GEOGRAPHIC RESOLUTION
 ↓
PSGC MATCH
 ↓
USER CONFIRMATION

Use official PSA PSGC reference data.

Preserve:

raw_input
normalized_address
region_code
province_code
municipality_city_code
barangay_code
latitude
longitude
resolution_source
resolution_confidence
reference_version
resolved_at

Never guess a barangay.

If resolution is ambiguous:

UNRESOLVED

Then request correction.

Business location and owner residential location are separate concepts.


---

15. REQUIREMENT DISCOVERY MVP

Do NOT build a universal rules engine first.

Implement one or more concrete workflows sufficient to demonstrate:

BUSINESS FACTS
 ↓
CONCRETE RULES
 ↓
APPLICABILITY
 ↓
EXPLANATION
 ↓
NEXT ACTION

Each rule must eventually support:

rule_id
version
jurisdiction
agency
source
effective_date
supersedes
last_reviewed

Do not claim nationwide coverage until authoritative coverage exists.


---

16. REQUIREMENT GRAPH

Requirements are graph nodes and relationships, not just checklist rows.

Conceptual model:

REQUIREMENT
 ├── applies_when
 ├── depends_on
 ├── requires_document
 ├── requires_information
 ├── submitted_to
 ├── authorized_actor
 ├── has_fee
 ├── has_deadline
 ├── has_validity
 ├── has_renewal
 ├── source
 ├── effective_date
 └── supersedes

The first implementation should prove the graph with a small concrete workflow.

Do not build a giant abstract graph engine before there are workflows consuming it.


---

17. ACTION MODEL

The dashboard must be driven by domain-produced actions.

Conceptually:

type ActionCandidate = {
  id: string
  businessId: string
  domain: string
  title: string
  reason: string
  sourceRefs: string[]
  missingData: string[]
  evidenceStatus: string
  confidence: number | null
  nextAction: string
  priority: string
  dueAt: string | null
  authorizedActors: string[]
  requiresConfirmation: boolean
}

The dashboard must not invent business actions independently of domain logic.


---

18. BUSINESS READINESS

Do not use fake compliance percentages.

Use:

Not started
In progress
Needs attention
Almost ready
Ready
Needs review
Unknown

Example:

Business Readiness

Identity                 COMPLETE
Location                COMPLETE
Activity                 COMPLETE
Registration             INCOMPLETE
Local requirements       NEEDS ATTENTION
Documents                INCOMPLETE
Tax setup                UNKNOWN


---

19. HOME SCREEN

The home screen answers:

> WHAT SHOULD I DO NEXT?



Example:

JUAN'S LUGAWAN

Operating
Registration: Incomplete
Compliance: Needs attention

YOUR NEXT ACTIONS

1. Confirm registration status
2. Review local requirements
3. Complete missing business information

Each action must explain:

what;

why;

missing information;

source;

who acts;

whether confirmation is required.



---

20. BUSINESS TENANCY

One user may eventually have multiple businesses.

The MVP should establish the correct tenancy architecture even if commercial multi-business limits are not yet implemented.

Every business-owned record must have a business context.

Never trust:

client-supplied business_id

without server-side membership authorization.

Business membership must determine access.


---

21. MULTI-BUSINESS ROADMAP

Future commercial model:

Free:

1 active business

Paid:

unlimited businesses

But this is an entitlement decision, not an MVP database hard-code.

Do not implement the old three-business ceiling.


---

22. MEMBERSHIP AND AUTHORITY

Minimum future roles:

OWNER
AUTHORIZED_REPRESENTATIVE
MANAGER
STAFF
PROFESSIONAL_REVIEWER

Government actions must use task-specific authority.

Do not give representatives blanket authority.


---

23. GOVERNMENT TRANSACTION BOUNDARY

e-NegosyoPH may:

explain;

organize;

identify requirements;

prepare checklists;

store evidence;

draft bounded materials;

show official sources;

track status;

remind;

prepare questions.


It may NOT independently:

file;

sign;

pay;

submit;

certify;

impersonate;

claim government approval.



---

24. BMBE

BMBE is one workflow, not the architecture of the whole product.

States:

UNKNOWN
POTENTIALLY_ELIGIBLE
NOT_ELIGIBLE_BASED_ON_KNOWN_FACTS
APPLICATION_IN_PROGRESS
VERIFIED
EXPIRED_NEEDS_REVIEW

Never equate potential eligibility with certification.

Use current authoritative DTI/BMBE sources.

BMBE pricing is a future commercial entitlement.


---

25. FREE NAVIGATOR

The free product provides:

business setup assessment;

business profile;

activity discovery;

classification;

location;

state assessment;

registration roadmap;

requirement discovery;

LGU-aware workflows where authoritative data exists;

requirement explanations;

document checklist;

official sources;

BMBE screening;

readiness;

next actions;

basic reminders.


Principle:

> STARTING RIGHT IS FREE.



Do not paywall essential orientation.


---

26. PAID OPERATING SYSTEM

Paid domains later include:

operations
stocks
records
tax readiness
advanced compliance
documents
insights
AI assistance
multi-business
representatives
advanced history

Principle:

> STARTING RIGHT IS FREE. RUNNING BETTER IS PAID.




---

27. OPERATING TRIAL

Do not start a trial at signup.

Start when the user first activates a paid operating capability.

Default:

45-day operating trial

Example:

Operating Trial
Day 12 of 45

Do not implement billing before the underlying operating workflow demonstrates value.


---

28. STOCKS

Stocks are a later vertical slice.

The initial stock capability should focus on:

priority items
quantity
unit
minimum/expected usage
lead time
supplier cadence
pack size
MOQ
waste
stockout risk
owner decision
outcome

Do not build full ERP inventory first.

Never invent exact reorder quantities when required facts are missing.


---

29. TAXES

Tax functionality is later.

Tax calculations must be deterministic.

Every result must identify:

period
taxpayer facts
registration facts
tax treatment
input coverage
missing facts
rule version
effective date
calculation
estimate/official boundary
warnings
next action

AI cannot determine final liability.

Never assume:

BMBE = no taxes


---

30. DOCUMENT VAULT

Documents are private by default.

Future support:

capture;

metadata;

issuing agency;

issue date;

expiry;

source;

verification;

requirement linkage;

version history.


Never store unnecessary secrets or portal passwords.


---

31. AI ARCHITECTURE

AI is an assistant layer.

Required pattern:

STRUCTURED BUSINESS DATA
+
VERSIONED RULES
+
AUTHORITATIVE SOURCES
        ↓
DETERMINISTIC DOMAIN SERVICE
        ↓
STRUCTURED RESULT
        ↓
MINIMUM NECESSARY CONTEXT
        ↓
AI EXPLANATION
        ↓
OWNER CONFIRMATION
        ↓
AUTHORIZED COMMAND

AI may:

explain;

summarize;

classify/suggest;

simplify;

translate;

ask questions;

identify contradictions;

draft bounded content.


AI may not:

invent requirements;

invent facts;

invent sources;

silently mutate business state;

claim unsupported certainty;

make final legal/tax decisions;

file;

sign;

pay.


If evidence is missing:

UNKNOWN
WHY UNKNOWN
WHAT FACT IS NEEDED

The app must remain functional without AI.


---

32. LANGUAGE

Support:

English
Filipino
Taglish

Do not translate official government names unnaturally.

Use plain language.


---

33. MOBILE UX

Target:

Android;

low-cost devices;

unstable connectivity;

busy users;

nontechnical users.


Therefore:

mobile-first;

progressive disclosure;

large tap targets;

minimal typing;

natural language;

automatic classification;

address search;

confirmation-based workflows;

explicit errors;

slow-network resilience.



---

34. OFFLINE

Initial offline strategy:

connectivity detection;

safe read cache where appropriate;

retry;

unsynced-state visibility.


Do not implement complex offline writes in MVP.

Never present stale compliance/tax/government approval information as confirmed.


---

35. TECHNICAL BASELINE

Unless repository archaeology proves a better option:

React Native
Expo
Expo Router
TypeScript
Supabase
PostgreSQL
Supabase Auth
Supabase Storage
PostgreSQL RLS

Prefer:

app/
src/
supabase/
tests/

Keep route files thin.

Prefer simple architecture.

Do not introduce microservices without evidence.


---

36. PRODUCTION ENGINEERING PRINCIPLE

The application must be designed so it can scale.

But:

> SCALE-READY IS NOT THE SAME AS SCALE-COMPLEX.



Do not introduce infrastructure merely because it exists on a list.

Every infrastructure capability must have:

trigger condition
risk addressed
MVP status
future status
implementation owner
measurement
rollback strategy


---

37. e-NegosyoPH ENGINEERING MATURITY MODEL

Use these stages:

STAGE 0 — LOCAL DEVELOPMENT
STAGE 1 — MVP
STAGE 2 — EARLY PRODUCTION
STAGE 3 — GROWING PRODUCTION
STAGE 4 — HIGH SCALE
STAGE 5 — MILLION-USER SCALE

Do not implement Stage 5 infrastructure during Stage 1 unless a specific security/reliability requirement makes it necessary.


---

38. STAGE 0 — LOCAL DEVELOPMENT

Required:

Git;

environment separation;

TypeScript;

lint;

formatting;

tests;

migration discipline;

local database workflow;

secrets outside source control;

deterministic seed/reference data strategy.


Avoid:

Kubernetes;

service mesh;

microservices;

distributed tracing infrastructure;

multi-region;

complex event buses.



---

39. STAGE 1 — MVP ENGINEERING

MVP must establish:

Security

Supabase Auth;

RLS;

server authorization;

secure database functions;

least privilege;

no privileged secrets in mobile bundle;

secure storage for local sensitive state;

input validation;

SQL injection protection through parameterized/database APIs;

XSS-safe rendering where applicable;

CORS configuration appropriate to actual endpoints;

CSRF consideration for browser-based privileged surfaces.


Reliability

request timeouts;

bounded retries;

exponential backoff for retryable operations;

idempotency for state-changing commands;

duplicate-submission protection;

transaction boundaries;

race-condition awareness;

optimistic locking/version checks where appropriate.


Database

proper indexes;

foreign keys;

constraints;

query analysis;

N+1 avoidance;

pagination;

connection management appropriate to Supabase architecture;

migration versioning;

rollback/recovery strategy.


Observability

At minimum:

structured application errors;

meaningful logs;

database error visibility;

basic metrics;

health checks where applicable.


Do not require a massive observability platform before there is a production need.


---

40. RATE LIMITING

Rate limiting is mandatory for externally reachable sensitive operations.

Identify separately:

authentication
classification requests
AI requests
address resolution
business creation
state-changing RPCs
document upload
future government workflow commands

Do not use one universal rate limit.

Rate limits must reflect:

abuse potential;

cost;

expected user behavior;

endpoint sensitivity.


Rate limits must be enforced server-side.

Client-side throttling is UX optimization, not security.


---

41. CACHING

Use caching selectively.

Potential e-NegosyoPH caches:

PSIC reference data
PSGC reference data
public regulatory metadata
read-only business summaries where safe
AI/classification results where deterministic and safely keyed

Never blindly cache:

authorization decisions;

sensitive business state;

government approval;

stale compliance results.


Cache keys must include all relevant dimensions.

Explicitly define:

TTL
invalidation
version
scope
privacy
staleness behavior


---

42. CACHE INVALIDATION

For every cache define:

What invalidates it?
Who can invalidate it?
What happens when stale?
What happens when source changes?

Reference datasets must be versioned.

Never let stale regulatory data silently appear current.


---

43. LOAD BALANCING

Do not implement custom load balancing in the MVP.

The deployment platform/Supabase infrastructure handles the initial application/database scaling.

Later, when application servers become horizontally replicated:

Client
 ↓
Load Balancer
 ↓
Stateless API instances

Application instances must remain stateless unless a specific state store exists.


---

44. REVERSE PROXY / API GATEWAY

Do not add a custom reverse proxy merely for architectural aesthetics.

Introduce an API gateway when there is a demonstrated need for:

centralized rate limiting;

API versioning;

authentication mediation;

request policies;

multiple backend services;

traffic control.


For MVP, use the platform's existing routing and Supabase architecture.


---

45. DOCKER

Do not Dockerize everything automatically.

Docker becomes justified when:

CI reproducibility requires it;

deployment requires it;

local environment parity requires it;

a backend service requires independent packaging.


Do not introduce Docker solely because production engineering lists contain Docker.


---

46. KUBERNETES

Kubernetes is explicitly OUT OF MVP SCOPE.

Do not introduce Kubernetes unless actual scale and operational requirements justify it.

Trigger conditions might include:

multiple independently deployable services;

significant horizontal scaling;

complex scheduling;

multi-cluster requirements;

organizational infrastructure maturity.


Until then:

managed infrastructure > self-managed Kubernetes


---

47. CI/CD

CI/CD is required early.

Every pull request should eventually verify:

install
typecheck
lint
unit tests
database migrations
database tests
security tests
build

Production deployment must be separated from development.

Never deploy unverified schema changes blindly.


---

48. DATABASE MIGRATIONS

Migrations are immutable history.

Never modify an already-applied migration.

Use:

new migration

for schema changes.

Every migration must be:

deterministic;

reviewable;

testable;

reversible where practical;

safe under deployment ordering.


Schema version must remain synchronized between code and database.


---

49. DATABASE INDEXING

Every important query must be evaluated for indexing.

Pay particular attention to:

business_id
user_id
membership
created_at
updated_at
status
reference_code
foreign keys
effective_date
jurisdiction
classification_code
PSGC codes

Do not create indexes blindly.

Use query plans where needed.

Avoid over-indexing write-heavy tables.


---

50. N+1 QUERIES

N+1 query patterns are prohibited in production workflows where they are avoidable.

Especially:

business
 → requirements
 → documents
 → actions
 → memberships

Prefer:

joins;

batched queries;

carefully designed RPCs;

aggregate reads;

precomputed read models where justified.



---

51. QUERY OPTIMIZATION

Do not optimize blindly.

Use evidence:

query plan
execution time
rows scanned
rows returned
index usage
frequency

Optimize the actual hot paths.


---

52. CONNECTION POOLING

Use the connection-management model provided by Supabase/PostgreSQL deployment.

Do not create uncontrolled direct database connections from mobile clients.

Mobile clients communicate through approved APIs/database interfaces.


---

53. READ REPLICAS

Not required for MVP.

Consider only when:

read workload materially exceeds primary capacity

and workload separation is proven useful.

Do not introduce read replicas merely to claim scalability.


---

54. PARTITIONING

Do not partition MVP tables prematurely.

Potential future candidates:

audit events;

historical obligations;

high-volume operational events;

notifications;

activity logs.


Partition only when:

volume;

retention;

query patterns;

maintenance


justify it.


---

55. SHARDING

Sharding is OUT OF MVP.

Do not design around sharding before there is evidence that a single PostgreSQL architecture cannot meet requirements.

Prefer:

well-indexed PostgreSQL
+
proper tenancy
+
query optimization
+
partitioning where justified

before sharding.


---

56. REPLICATION

Use managed PostgreSQL/Supabase durability and replication capabilities.

The application must not invent its own replication system.

Define future recovery objectives:

RPO
RTO

when production scale requires them.


---

57. TRANSACTIONS

Any operation that changes multiple related records atomically must use an appropriate database transaction/RPC.

Example:

create business
+
create membership
+
initialize business state

must not leave a partially initialized business.


---

58. IDEMPOTENCY

State-changing commands must be evaluated for duplicate execution.

Examples:

create business
confirm classification
confirm location
create action
upload evidence
change business state

Where duplicate execution could cause corruption, use idempotency keys or unique constraints.


---

59. RACE CONDITIONS

Explicitly test:

two devices
same user
same business
same state
same command

Examples:

two classification confirmations;

duplicate business creation;

simultaneous business switching;

concurrent state updates.


Use:

database constraints;

transactions;

version checks;

atomic commands.



---

60. OPTIMISTIC LOCKING

Use optimistic concurrency when two legitimate clients may edit the same business state.

Possible pattern:

version = N

update only if version = N

version → N + 1

Do not overwrite newer state silently.


---

61. PESSIMISTIC LOCKING

Use database locks only when the operation truly requires serialized access.

Avoid broad locks.

Avoid locking entire business records unnecessarily.


---

62. DISTRIBUTED LOCKS

Do not introduce distributed locks in MVP.

If later required:

identify exact invariant;

prove database transaction mechanisms insufficient;

define failure recovery;

define lock expiration;

define ownership;

test crash scenarios.



---

63. DEADLOCKS

Database code must avoid unnecessary lock ordering differences.

When introducing multiple locks:

define consistent ordering

Test concurrent transactions.


---

64. TIMEOUTS

Every network boundary must have bounded timeouts.

Never allow:

request hangs forever

Differentiate:

user interaction timeout
external API timeout
database timeout
AI timeout
background job timeout


---

65. RETRIES

Retry only operations that are safely retryable.

Never blindly retry:

payment
government submission
state-changing commands

unless idempotency is established.


---

66. EXPONENTIAL BACKOFF

For transient failures:

attempt
 ↓
short delay
 ↓
longer delay
 ↓
bounded retry
 ↓
fail clearly

Use jitter where appropriate.

Never create retry storms.


---

67. CIRCUIT BREAKERS

Not required for simple MVP dependencies.

Introduce when an external dependency can cause cascading failures.

Potential future targets:

geocoding;

AI providers;

payment providers;

government APIs;

external regulatory data services.


Circuit breaker states:

CLOSED
OPEN
HALF_OPEN


---

68. MESSAGE QUEUES

Do not introduce a queue simply because queues are considered “production architecture.”

Use queues when a task is:

asynchronous;

expensive;

retryable;

not appropriate for request/response;

independently scalable.


Potential future e-NegosyoPH queue workloads:

document processing
AI jobs
large imports
notifications
regulatory data ingestion
analytics aggregation


---

69. PUB/SUB

Use pub/sub only when multiple independent consumers genuinely need the same event.

Potential future:

business_state_changed
document_expiring
requirement_updated
trial_started
trial_ending

Do not create an event bus for simple CRUD.


---

70. EVENT-DRIVEN ARCHITECTURE

The domain should be event-aware without requiring event-driven infrastructure immediately.

MVP can use:

command
 ↓
transaction
 ↓
state

Later:

command
 ↓
transaction
 ↓
domain event
 ↓
consumers

Do not replace simple transactions with distributed events prematurely.


---

71. DISTRIBUTED TRANSACTIONS

Avoid distributed transactions.

Keep domain operations inside PostgreSQL transactions whenever possible.

If future services require cross-service consistency:

use explicit workflows;

idempotency;

compensating actions;

durable events.



---

72. SAGA PATTERN

Sagas are FUTURE architecture.

Only use when one business workflow legitimately spans independent services.

Do not implement Saga infrastructure in MVP.


---

73. DEAD LETTER QUEUES

Future asynchronous jobs must eventually have:

retry policy
dead-letter state
failure reason
replay mechanism
operator visibility

Not required for MVP synchronous workflows.


---

74. CRON / SCHEDULED JOBS

Use scheduled jobs later for:

reminders;

expiry checks;

compliance review;

trial notifications;

document expiry;

regulatory dataset refresh;

recurring operational analysis.


Every scheduled job must be:

idempotent;

observable;

retry-safe;

bounded.



---

75. WEBSOCKETS / SSE / LONG POLLING

Do not introduce real-time transport until there is a real user need.

MVP can use normal request/response.

Future use cases:

long-running AI jobs;

collaborative representative workflows;

real-time notifications;

background processing status.


Use the simplest mechanism that satisfies the workflow.


---

76. API VERSIONING

Establish API/domain command compatibility before external consumers exist.

Do not create unnecessary versions.

When a breaking external contract is unavoidable:

v1
v2

with migration/deprecation strategy.


---

77. WEBHOOKS

Future external integrations must validate:

signature;

timestamp;

replay protection;

idempotency;

event version;

source.


Never trust webhook payloads blindly.


---

78. SEMANTIC VERSIONING

Use semantic versioning where it provides meaningful contract communication.

Distinguish:

mobile app version
database migration version
API version
reference dataset version
classification version
rules version

They are not the same thing.


---

79. SECRETS MANAGEMENT

Never put:

service-role keys;

database passwords;

private API secrets;

provider credentials


in the mobile bundle.

Use:

environment secrets
managed secret storage
server-side functions

Rotate secrets when necessary.


---

80. AUTH / IAM

Authentication identifies the user.

Authorization determines what the user may do.

Never confuse the two.

Every sensitive command must verify:

authenticated user
+
business membership
+
role
+
task authority
+
entitlement

where applicable.


---

81. JWT ROTATION

Use Supabase Auth/session management.

Do not invent custom JWT handling unnecessarily.

Never treat a decoded client token as sufficient authorization.

Server-side authorization remains authoritative.


---

82. TLS

All production network communication must use TLS.

Never transmit sensitive business data over plaintext production channels.


---

83. ENCRYPTION

Use:

encryption in transit
encryption at rest

through managed infrastructure where available.

For especially sensitive document workflows, evaluate application-level encryption where justified.

Do not invent cryptography.


---

84. WAF / DDOS

Do not build a custom WAF.

Use managed infrastructure when production exposure justifies it.

At scale:

CDN / edge
 ↓
WAF
 ↓
API gateway
 ↓
application


---

85. CORS

Restrict origins for browser-based services.

Do not use:

Access-Control-Allow-Origin: *

for privileged browser APIs without a specific reason.


---

86. CSRF

Mobile token-based APIs have different CSRF characteristics from browser cookie-based sessions.

If a browser administrative surface is introduced, explicitly evaluate CSRF protection.

Do not assume mobile architecture eliminates all web security concerns.


---

87. SQL INJECTION

Use:

parameterized queries;

Supabase client APIs;

validated RPC parameters;

safe dynamic SQL.


Never concatenate untrusted input into SQL.


---

88. XSS

User-provided:

business names;

descriptions;

documents;

notes;

AI output


must never be rendered as trusted executable HTML.


---

89. SSRF

Any future server-side URL fetching must validate:

scheme;

hostname;

private IP ranges;

redirects;

DNS rebinding;

response size;

timeout.


Never allow arbitrary user URLs to become server-side network requests without controls.


---

90. API GATEWAY / EDGE

At higher scale the preferred architecture may evolve toward:

Mobile App
    ↓
CDN / Edge
    ↓
WAF / Rate Limiting
    ↓
API Gateway
    ↓
Stateless Application Services
    ↓
PostgreSQL / Storage / Queue

But this is NOT MVP architecture.


---

91. CDN

Use CDN/edge caching for:

static assets;

public reference data;

public documentation;

cache-safe content.


Never cache private business data publicly.


---

92. FEATURE FLAGS

Feature flags should be introduced before risky production rollouts.

Potential flags:

psic_revision
new_onboarding
new_requirement_graph
bmbe_screening
stock_recommendations
ai_explanations
new_dashboard

Flags must be:

server-aware where security-sensitive;

auditable;

removable.


Feature flags are not authorization.


---

93. BLUE-GREEN DEPLOYMENT

Future production strategy.

Use when:

database compatibility permits;

rollback must be rapid;

infrastructure supports parallel environments.


Not required for MVP.


---

94. CANARY RELEASES

Future strategy for risky changes.

Example:

1%
 ↓
5%
 ↓
25%
 ↓
100%

Only progress when:

error rate;

latency;

crash rate;

business metrics


remain acceptable.


---

95. ROLLING DEPLOYMENTS

Prefer platform-managed rolling deployments when horizontally scaled.

Database compatibility must be considered.

Never deploy a breaking database migration before compatible application code exists.


---

96. ROLLBACKS

Every production deployment must have a rollback plan.

Application rollback and database rollback are separate concerns.

Prefer additive migrations where possible.


---

97. HEALTH CHECKS

Production services should expose appropriate health information.

Distinguish:

LIVENESS

from:

READINESS

Do not mark a service unhealthy merely because an optional dependency is temporarily unavailable.


---

98. MONITORING

Track at minimum as production matures:

request volume
error rate
latency
P50
P95
P99
database errors
authentication failures
AI failures
classification failures
location resolution failures
business creation failures


---

99. LOGGING

Logs must be:

structured;

searchable;

correlated;

privacy-conscious.


Never log:

passwords;

auth tokens;

secrets;

unnecessary identity information;

document contents.



---

100. DISTRIBUTED TRACING

Not required in MVP.

Introduce when multiple services create cross-system latency/debugging problems.

Use correlation/request IDs earlier where useful.


---

101. METRICS

Product metrics should eventually include:

signup_started
business_created
activity_entered
classification_suggested
classification_confirmed
location_entered
location_confirmed
journey_completed
first_action_viewed
first_action_completed
return_session

These are more valuable initially than generic infrastructure vanity metrics.


---

102. ALERTING

Alert on user-impacting conditions.

Examples:

high authentication failure rate
business creation failures
database availability
elevated API error rate
P99 latency
storage failure
queue backlog
AI provider outage

Do not alert on every log message.


---

103. SLI / SLO / ERROR BUDGET

Introduce explicit SLOs once real production traffic exists.

Potential SLI:

successful business creation rate

Potential SLO:

99.9% successful business creation

Do not invent final SLO values before observing production behavior.

Error budgets should influence release velocity once the product has sufficient traffic.


---

104. OBSERVABILITY PRINCIPLE

Observability must answer:

WHAT FAILED?
WHERE?
FOR WHICH WORKFLOW?
FOR WHICH VERSION?
HOW MANY USERS?
IS DATA SAFE?
CAN IT RECOVER?

Do not collect telemetry merely because it is technically possible.


---

105. MEMORY LEAKS

Mobile application must be tested for:

listeners;

subscriptions;

timers;

navigation lifecycle;

image/document resources;

large cached datasets.


Avoid retaining business state unnecessarily.


---

106. GARBAGE COLLECTION / MEMORY

Do not optimize garbage collection prematurely.

Instead:

release references;

paginate;

avoid huge in-memory datasets;

avoid loading entire PSIC/PSGC datasets into screens;

virtualize large lists.



---

107. BACKPRESSURE

Future asynchronous systems must prevent:

producer > consumer capacity

Examples:

AI requests;

document processing;

notifications;

regulatory ingestion.


Use bounded queues and concurrency limits.

Not required for synchronous MVP flows.


---

108. AUTOSCALING

Use managed autoscaling where available.

Scale based on observed:

CPU;

memory;

request concurrency;

queue depth;

database pressure.


Do not autoscale blindly.


---

109. HORIZONTAL VS VERTICAL SCALING

Preferred early path:

optimize
 ↓
vertical scaling
 ↓
read optimization
 ↓
horizontal application scaling
 ↓
specialized infrastructure

Do not jump to distributed architecture prematurely.


---

110. LATENCY

Track latency of the core funnel:

login
business creation
classification
location resolution
state generation
dashboard load

Optimize user-visible bottlenecks first.


---

111. P99 / TAIL LATENCY

Do not rely only on averages.

Monitor P95/P99 once production traffic is meaningful.

Averages can hide:

slow 1% of users

which can represent significant mobile-network problems.


---

112. NETWORK PARTITIONS

The mobile application must assume connectivity can disappear.

Every network workflow should define:

loading
success
timeout
offline
retry
duplicate retry
partial failure

Never leave the user guessing whether an action succeeded.


---

113. CLOCK SKEW

Do not trust mobile device time for authoritative deadlines.

Server time is authoritative for:

trial dates;

expiry;

compliance deadlines;

authorization validity;

audit timestamps.



---

114. DNS / HTTP

Use standard HTTPS APIs.

Do not introduce custom transport protocols unless justified.

gRPC is NOT required for MVP.

HTTP/2/HTTP/3 are deployment/platform concerns unless a concrete optimization requires application changes.


---

115. API CONTRACTS

Commands and reads must have explicit contracts.

Validate:

input
authorization
business context
state
expected version

Return structured errors.

Do not expose raw database errors to users.


---

116. DISASTER RECOVERY

Production must eventually define:

RPO
RTO
backup frequency
backup verification
restore procedure

A backup that has never been restored/tested is not sufficient evidence of recoverability.


---

117. FAILOVER

Use managed PostgreSQL/Supabase failover capabilities where available.

Application code should tolerate transient database/network failures.


---

118. MULTI-REGION

Explicitly OUT OF MVP.

Consider only when:

user geography;

latency;

availability requirements;

regulatory/data-residency needs


justify it.

Primary target is Philippine users.


---

119. CHAOS ENGINEERING

Do not perform destructive chaos experiments on production casually.

Future controlled tests may simulate:

database latency;

dependency failure;

queue failure;

network failure;

stale cache;

AI outage.



---

120. COST OPTIMIZATION

Cost must be treated as an engineering constraint.

Monitor:

database
storage
AI calls
geocoding
reference data services
network egress
notifications
compute
observability

Never introduce an expensive dependency without understanding its per-user economics.


---

121. AI COST CONTROL

AI requests must eventually support:

bounded input;

bounded output;

caching where safe;

model selection;

rate limits;

retry limits;

timeout;

fallback;

usage accounting.


Do not call an expensive model when deterministic logic is sufficient.


---

122. COLD STARTS

For serverless functions:

keep startup reasonable;

avoid huge dependencies;

avoid loading massive datasets per invocation;

cache immutable reference data safely.


Do not optimize cold starts before measuring them.


---

123. SERVERLESS LIMITS

Every serverless function must respect:

execution time;

memory;

payload size;

concurrency;

connection limits.


Long-running workloads belong in asynchronous processing when justified.


---

124. DEPENDENCY HELL

Before adding a package:

1. identify exact problem;


2. determine whether existing platform solves it;


3. evaluate maintenance;


4. evaluate bundle size;


5. evaluate security;


6. evaluate license;


7. evaluate compatibility with Expo;


8. document why it is needed.



Do not install packages merely because a tutorial uses them.


---

125. BUILD CACHING

CI should eventually cache:

npm dependencies;

Expo build dependencies;

database tooling where safe.


Caching must never compromise reproducibility.


---

126. INFRASTRUCTURE AS CODE

Do not introduce Terraform/Helm during MVP unless the deployment environment requires them.

When infrastructure becomes sufficiently complex:

infrastructure
 ↓
version-controlled configuration
 ↓
review
 ↓
CI/CD


---

127. TERRAFORM

Future only if infrastructure complexity justifies it.

Do not create Terraform files for infrastructure that is already managed by Supabase/Expo/platform services without a real operational benefit.


---

128. HELM

Future only if Kubernetes exists.

Therefore:

NO KUBERNETES
→ NO HELM

for MVP.


---

129. PRODUCTION INCIDENTS

Every serious production incident should produce:

incident summary
impact
timeline
root cause
contributing factors
detection gap
resolution
preventive action
owner


---

130. POSTMORTEMS

Postmortems should be blameless.

Focus on:

system
process
detection
recovery
prevention

not individual blame.


---

131. ON-CALL

Do not create formal 24/7 on-call infrastructure before the product has operational need.

But document:

who owns production
how failures are detected
how deployment is rolled back
how incidents are escalated


---

132. REPOSITORY ARCHAEOLOGY

Before implementation, inspect:

negosyo-os

At minimum:

README.md
PROJECT_STATE.md
PRODUCT_SPEC.md
CLAUDE.md
docs/PROJECT_BLUEPRINT.md
docs/TECHNICAL_FOUNDATION.md
docs/BUILD_PLAN.md
docs/DECISION_LOG.md
docs/DEVELOPMENT_WORKFLOW.md
docs/AI_EXECUTION_PROTOCOL.md
docs/CLAUDE_SKILLS_POLICY.md
RISK_REGISTER.md
TEST_STRATEGY.md

Inspect:

routes;

authentication;

business onboarding;

tenancy;

memberships;

RLS;

RPCs;

migrations;

database tests;

validation;

dashboard;

lifecycle;

actions;

evidence;

stocks;

taxes;

AI boundaries.


negosyoos-saas

Inspect:

README;

package.json;

app;

components;

constants;

hooks;

assets;

routing;

UI;

business concepts.



---

133. EVIDENCE CLASSIFICATION

Every discovered concept must be classified:

VERIFIED
IMPLEMENTED_UNVERIFIED
DOCUMENTED_ONLY
PLANNED
RESEARCH_REQUIRED
OUT_OF_SCOPE
SUPERSEDED

Never silently promote:

DOCUMENTED_ONLY

to:

VERIFIED


---

134. ARCHAEOLOGY REPORT

Before implementation produce:

Repository Reconciliation

Compare:

negosyo-os
vs
negosyoos-saas
vs
e-negosyoph

Identify:

reusable architecture;

obsolete architecture;

product conflicts;

security decisions;

database concepts;

UI concepts;

concepts to discard;

missing capabilities;

unresolved founder decisions.



---

135. PRODUCT STATE GRAPH

Produce an explicit graph.

At minimum:

USER
 ↓
BUSINESS
 ├── IDENTITY
 ├── ACTIVITY
 │    ├── CATEGORY
 │    └── PSIC
 ├── LOCATION
 │    └── PSGC
 ├── LIFECYCLE
 ├── REGISTRATION
 ├── REQUIREMENTS
 ├── DOCUMENTS
 ├── BMBE
 ├── TAX
 ├── OPERATIONS
 ├── STOCK
 ├── RECORDS
 ├── REPRESENTATIVES
 ├── AUTHORITY
 ├── OBLIGATIONS
 └── ACTIONS

Then show relationships and state transitions.


---

136. ONBOARDING DECISION GRAPH

Produce:

BUSINESS NAME
 ↓
ACTIVITY
 ↓
CLASSIFICATION
 ├── HIGH CONFIDENCE → SUGGEST
 ├── MEDIUM → SHOW CANDIDATES
 └── LOW → ASK CLARIFICATION
 ↓
LOCATION
 ├── RESOLVED → CONFIRM
 └── AMBIGUOUS → CORRECT
 ↓
CURRENT STATE
 ↓
MINIMUM QUESTIONS
 ↓
PERSONALIZED STATE
 ↓
ACTION GRAPH


---

137. REQUIREMENT DEPENDENCY GRAPH

Show:

FACTS
 ↓
APPLICABILITY
 ↓
REQUIREMENT
 ↓
DEPENDENCY
 ↓
INFORMATION
 ↓
DOCUMENT
 ↓
AUTHORIZED ACTOR
 ↓
OWNER ACTION
 ↓
EVIDENCE
 ↓
NEXT STATE


---

138. COMMERCIAL ENTITLEMENT GRAPH

Future architecture:

USER
 ↓
SUBSCRIPTION
 ↓
PLAN
 ↓
ENTITLEMENTS
 ↓
BUSINESS ACCESS

Include:

Navigator
Operations
Taxes
Compliance
Documents
AI
Insights
Multiple Businesses
Representatives
Advanced History

BMBE special plan is an entitlement override.

Pricing must be configurable.


---

139. IMPLEMENTATION SEQUENCE

The implementation sequence is:

M0 — Repository Foundation

Audit and establish:

Expo;

TypeScript;

routing;

Supabase;

auth;

environments;

migrations;

testing;

CI.


M1 — MVP Business Journey

Auth
 ↓
Create Business
 ↓
Activity
 ↓
PSIC
 ↓
Location
 ↓
State
 ↓
Readiness
 ↓
Actions
 ↓
Persistence

M2 — Concrete Requirement Workflow

Business State
 ↓
Requirement Discovery
 ↓
Dependency
 ↓
Document Checklist
 ↓
Owner Action
 ↓
Status
 ↓
Evidence

Use a real jurisdictional workflow backed by primary sources.

M3 — BMBE

Facts
 ↓
Screen
 ↓
Missing Facts
 ↓
Potential Eligibility
 ↓
Owner Review
 ↓
Preparation

M4 — Operating Trial

Paid capability activation
 ↓
45-day trial
 ↓
Stock/Operations
 ↓
First useful recommendation
 ↓
Owner decision
 ↓
Outcome

M5 — Records & Tax Readiness

Records
 ↓
Period
 ↓
Missing data
 ↓
Deterministic calculation/readiness
 ↓
Owner review

M6 — Entitlements & Commercialization

Subscription
 ↓
Entitlements
 ↓
45-day trial
 ↓
Paid
 ↓
BMBE special plan
 ↓
Multiple businesses

M7 — Production Hardening

Only after real workflows work:

rate limiting;

caching;

observability;

performance;

background jobs;

stronger resilience;

deployment strategy;

backups/recovery;

production alerting.


M8 — Scale Architecture

Only when metrics justify:

horizontal scaling;

API gateway;

CDN;

queues;

event-driven workflows;

read replicas;

partitioning;

advanced infrastructure;

possibly Kubernetes.



---

140. IMPLEMENTATION LOOP

For every capability:

STEP 1 — RECONCILE
Inspect current code, docs, DB, tests, history.

STEP 2 — MODEL
Define user problem, workflow, state, data, authority, failure cases.

STEP 3 — GRAPH
Identify nodes, dependencies, prerequisites, downstream effects, ownership, authority, evidence.

STEP 4 — IMPLEMENT
Build the smallest vertical slice.

STEP 5 — TEST
Run required checks.

STEP 6 — BREAK IT
Test:
- missing data;
- wrong data;
- stale data;
- wrong business;
- unauthorized actor;
- failed network;
- duplicate action;
- concurrent action;
- AI unavailable.

STEP 7 — FIX
Make the smallest safe correction.

STEP 8 — RE-TEST
Run tests again.

STEP 9 — VERIFY
Assign evidence status.

STEP 10 — DOCUMENT
Record:
- files;
- migrations;
- tests;
- results;
- risks;
- unresolved questions.

STEP 11 — LOOP
Select the next smallest valuable capability.


---

141. GIT SAFETY

Before modifying anything:

git status
git branch --show-current
git log -1 --oneline
git remote -v
tree / relevant repository inspection

Report:

Current branch
Current commit
Git status
Remote
Untracked files
Modified files
Deleted files
Potential conflicts

Never automatically:

commit;

push;

merge;

reset;

rewrite history;

delete branches.



---

142. EXPECTED FILE-CHANGE REPORT

Before implementation state:

Expected files to change:
- ...

Expected new files:
- ...

Expected migrations:
- ...

Expected tests:
- ...

Explicitly excluded:
- ...

If implementation requires changing the scope, stop and explain why before broadening it.


---

143. TESTING REQUIREMENTS

Every vertical slice requires:

Client

typecheck;

lint;

unit tests;

route tests;

integration tests;

practical E2E.


Database

migration reset;

schema validation;

tenant-positive tests;

tenant-negative tests;

RLS;

RPC authorization;

authority tests;

entitlement tests where applicable.


Classification

Test:

valid;

ambiguous;

multiple candidates;

manual override;

old version;

missing classification.


Location

Test:

valid;

incomplete;

ambiguous;

city/province collision;

barangay;

PSGC mismatch;

reference version.


Compliance

Test:

applicable;

not applicable;

missing source;

expired rule;

superseded rule;

missing evidence.


AI

Test:

unsupported claim;

prompt injection;

missing evidence;

source preservation;

schema validation;

AI unavailable.



---

144. FAILURE-FIRST ENGINEERING

Do not test only the happy path.

For every workflow explicitly ask:

What if the user:
- taps twice?
- loses internet?
- changes business?
- uses another device?
- changes the answer?
- gives incomplete data?
- gives contradictory data?
- returns next week?
- has stale reference data?
- is unauthorized?
- is a representative?
- loses their session?


---

145. DATA INTEGRITY

The database is authoritative for persisted business state.

Do not allow the client to manufacture:

membership;

authority;

entitlement;

verified compliance;

verified BMBE;

government approval;

tax determination.



---

146. SECURITY INVARIANTS

These must always hold:

USER can access only authorized businesses.

BUSINESS DATA is tenant-isolated.

CLIENT input is untrusted.

AI output is untrusted.

REFERENCE DATA has provenance.

REGULATORY RULES have versions.

AUTHORITY is explicit.

ENTITLEMENTS are server-enforced.

STATE CHANGES are authorized.

AUDITABLE actions have audit history.


---

147. PRODUCTION READINESS GATE

Do not call a capability production-ready until:

Functional tests PASS
Security tests PASS
Tenant isolation PASS
Error handling PASS
Duplicate handling PASS
Network failure behavior PASS
Migration verification PASS
Relevant observability exists
Rollback/recovery is understood
Known limitations documented


---

148. EVIDENCE STATUS

Use:

VERIFIED
IMPLEMENTED_UNVERIFIED
DOCUMENTED_ONLY
PLANNED
RESEARCH_REQUIRED
OUT_OF_SCOPE
SUPERSEDED

A feature is not:

VERIFIED

until execution evidence exists.


---

149. REQUIRED COMPLETION REPORT

For every completed slice report exactly:

CAPABILITY

USER PROBLEM

WORKFLOW

STATE CHANGES

GRAPH IMPACT

FILES CHANGED

DATABASE IMPACT

SECURITY IMPACT

PRIVACY IMPACT

LEGAL / COMPLIANCE IMPLICATIONS

ENGINEERING / SCALE IMPACT

TESTS EXECUTED

TEST RESULTS

FAILURE TESTS EXECUTED

TESTS NOT EXECUTED

KNOWN LIMITATIONS

EVIDENCE STATUS

FOUNDER DECISIONS STILL REQUIRED

NEXT RECOMMENDED SLICE

Never say:

DONE

when required verification has not happened.


---

150. FIRST ACTION NOW

Do NOT start coding the MVP immediately.

First perform the repository audit against the REAL:

/e-negosyoph

worktree.

Then inspect the two archaeological repositories.

Then produce, in this order:

1. REAL WORKTREE AUDIT

Current branch
Current commit
Git status
Remote
Project tree
Existing app structure
Existing database structure
Existing tests
Existing dependencies
Existing configuration
Detected problems

2. REPOSITORY RECONCILIATION

negosyo-os
vs
negosyoos-saas
vs
e-negosyoph

Classify findings using the evidence protocol.

3. PRODUCT STATE GRAPH

Produce the actual graph for e-NegosyoPH.

4. ONBOARDING DECISION GRAPH

Produce the actual decision graph.

5. REQUIREMENT DEPENDENCY GRAPH

Produce the first concrete requirement graph.

6. COMMERCIAL ENTITLEMENT GRAPH

Produce the future entitlement architecture without implementing billing.

7. MVP BOUNDARY

Explicitly list:

MUST BUILD NOW
SHOULD BUILD AFTER MVP
DO NOT BUILD YET

8. ENGINEERING MATURITY PLAN

Map infrastructure concerns to:

MVP
EARLY PRODUCTION
GROWTH
HIGH SCALE
MILLION-USERS

Do NOT blindly implement all infrastructure concerns now.

9. FIRST VERTICAL SLICE PLAN

Define exact:

files
database tables
migrations
routes
components
services
tests
security policies
RLS
commands

10. IMPLEMENT M1

Only after the above reconciliation is complete.

Implement:

AUTH
 ↓
CREATE BUSINESS
 ↓
ACTIVITY
 ↓
PSIC SUGGESTION
 ↓
CONFIRM / CHANGE
 ↓
ADDRESS
 ↓
LOCATION RESOLUTION
 ↓
CONFIRM LOCATION
 ↓
MINIMUM STATE QUESTIONS
 ↓
INITIAL STATE
 ↓
READINESS
 ↓
NEXT ACTIONS
 ↓
PERSISTENCE

Then run the actual tests.

Then break the workflow deliberately.

Then fix.

Then retest.

Then report evidence.


---

151. IMPORTANT ARCHITECTURAL RULE

Do not confuse:

MVP simplicity

with:

architectural naivety

The MVP should be simple in implementation while preserving the invariants required for future scale.

Therefore:

DO establish early:

proper tenancy;

RLS;

authorization;

migrations;

indexes;

validation;

idempotency where needed;

timeouts;

bounded retries;

error handling;

observability foundations;

CI;

environment separation;

versioned reference data;

auditability;

clean domain boundaries.


DO NOT prematurely establish:

Kubernetes;

microservices;

service mesh;

Saga;

distributed transactions;

Kafka/event bus;

sharding;

multi-region;

read replicas;

complex distributed locking;

custom API gateway;

elaborate infrastructure-as-code;

full event sourcing.


The architecture must be:

> boring where boring is correct, sophisticated where sophistication is justified.




---

152. FINAL PRODUCT PRINCIPLE

e-NegosyoPH wins when the owner opens the app and can immediately understand:

WHERE AM I?

WHAT MATTERS?

WHAT IS MISSING?

WHY DOES IT MATTER?

WHAT SHOULD I DO NEXT?

WHO SHOULD DO IT?

WHAT DOCUMENT DO I NEED?

WHERE DO I GO?

WHAT SHOULD I EXPECT?

WHAT EVIDENCE SHOULD I KEEP?

WHAT SHOULD I REVIEW NEXT?

The product should make the owner feel:

> “Hindi ko kailangan manghula.”



The system should remain trustworthy because:

> Rules and evidence determine. AI explains. The owner decides.



And the engineering system should remain trustworthy because:

> Evidence determines implementation status. Metrics determine scale. Simplicity precedes distribution.



---

## The most important correction

I would make this distinction very explicit to the coding agent:

### **e-NegosyoPH MVP**

0

```text
                 e-NEGOSYOPH MVP

                     USER
                       │
                       ▼
                  AUTHENTICATION
                       │
                       ▼
                CREATE BUSINESS
                       │
                       ▼
               WHAT DO YOU DO?
                       │
                       ▼
              ACTIVITY DISCOVERY
                       │
                       ▼
               PSIC SUGGESTION
                  │          │
             CONFIRM       CHANGE
                  └────┬─────┘
                       ▼
                 ENTER ADDRESS
                       │
                       ▼
               PSGC RESOLUTION
                  │          │
              CONFIRM      CORRECT
                  └────┬─────┘
                       ▼
              CURRENT BUSINESS STATE
                       │
                       ▼
             MINIMUM STATE QUESTIONS
                       │
                       ▼
              BUSINESS READINESS
                       │
                       ▼
            PERSONALIZED NEXT ACTIONS
                       │
                       ▼
                OWNER DECISION
                       │
                       ▼
                STATE PERSISTS
                       │
                       ▼
              REOPEN APP / REHYDRATE
                       │
                       ▼
               CORRECT NEXT ACTION

That is the MVP.

Not inventory.

Not taxes.

Not billing.

Not BMBE automation.

Not an AI chatbot.

Not a giant compliance engine.


---

And the engineering roadmap is deliberately different

The giant list you found is useful, but the mistake would be turning it into a checklist where every item must be implemented immediately.

For e-NegosyoPH, I'd classify it like this:

Engineering concern	MVP	Later

Auth / IAM	NOW	—
RLS / tenancy	NOW	—
Input validation	NOW	—
DB indexes	NOW	optimize later
Transactions	NOW	—
Idempotency	NOW where needed	expand
Timeouts	NOW	—
Bounded retries/backoff	NOW	tune
CI/CD	NOW	mature
Secrets management	NOW	mature
Logging	NOW	mature
Basic monitoring	NOW	mature
Rate limiting	NOW for sensitive/costly endpoints	sophisticated limits
Caching	selectively	expand
Query optimization	NOW where needed	deeper
N+1 prevention	NOW	—
Connection management	NOW via managed stack	optimize
Feature flags	early	mature
Health checks	early production	—
Metrics	early	advanced
P95/P99	production	—
SLO/SLI	production	mature
Distributed tracing	later	yes
Message queues	later	yes
Pub/Sub	later	yes
Event-driven architecture	later	yes
Circuit breakers	later	yes
DLQ	later	yes
WebSockets/SSE	only if workflow needs it	—
Read replicas	later	if justified
Partitioning	later	if justified
Sharding	no foreseeable MVP need	potentially
Kubernetes	NO	only if justified
Helm	NO	Kubernetes-dependent
Terraform	NO unless deployment requires	later
Multi-region	NO	only if justified
CDN	later / platform-managed	yes
WAF	production/platform	yes
Blue-green	later	yes
Canary	later	yes
Autoscaling	platform-managed	yes
Chaos engineering	later	yes
Formal on-call	later	yes
Postmortems	production incidents	yes


> We are engineering e-NegosyoPH to eventually survive serious scale, but we are not pretending that a zero-user MVP needs the infrastructure topology of a million-user distributed system.



The architectural goal is not “build everything on the list.”

It is:

> Build the MVP so that when a concern becomes necessary, the architecture does not have to be thrown away.



And the first real implementation target is now unambiguous:

/e-negosyoph → audit the actual worktree → reconcile archaeology → establish M0 → implement M1.

No inventory detour. No billing detour. No giant rules-engine detour. No Kubernetes cosplay.