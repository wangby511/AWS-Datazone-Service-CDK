# AWS DataZone Service - TypeScript CDK Infrastructure

This repository contains the AWS CDK (TypeScript) infrastructure-as-code definitions for the AWS DataZone mock service. It provisions the Amazon API Gateway REST API, AWS Lambda backend functions (API Dispatcher + SQS Async Worker), Amazon SQS queues (main queue + DLQ), Amazon DynamoDB tables (with GSIs and PITR), IAM permissions, and environment variables.

## Architecture & Resources

* **DynamoDB Tables** (22 tables, `PAY_PER_REQUEST`, Point-in-Time Recovery enabled on domain tables):
  * `Domain`: Partition Key `id`
  * `DomainUnit`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-parent` (`parentDomainUnitId`)
  * `UserProfile`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-user-key` (`userKey`)
  * `Project`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-domain-unit` (`domainUnitId`)
  * `ProjectMembership`: Composite Key `projectId` + `memberKey`, GSIs `by-domain` (`domainId`), `by-member` (`memberKey`)
  * `EnvironmentProfile`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-project` (`projectId`)
  * `Environment`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-project` (`projectId`), `by-profile` (`environmentProfileId`)
  * `Asset`: Composite Key `id` + `revisionKey` (`LATEST` / `REV#<n>`), GSIs `by-domain` (`domainId` + `revisionKey`), `by-project` (`owningProjectId` + `revisionKey`), `by-external-id` (`externalIdKey` + `revisionKey`), `by-listing-id` (`listingId` + `revisionKey`)
  * `AssetFilter`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-asset` (`assetId`)
  * `DataProduct`: Composite Key `id` + `revisionKey` (`LATEST` / `REV#<n>`), GSIs `by-domain` (`domainId` + `revisionKey`), `by-project` (`owningProjectId` + `revisionKey`), `by-listing-id` (`listingId` + `revisionKey`)
  * `FormType`: Composite Key `typeKey` + `revisionKey` (`LATEST` / `REV#<n>`), GSIs `by-domain` (`domainId` + `revisionKey`), `by-project` (`owningProjectId` + `revisionKey`)
  * `AssetType`: Composite Key `typeKey` + `revisionKey` (`LATEST` / `REV#<n>`), GSIs `by-domain` (`domainId` + `revisionKey`), `by-project` (`owningProjectId` + `revisionKey`)
  * `Glossary`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-project` (`owningProjectId`)
  * `GlossaryTerm`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-glossary` (`glossaryId`)
  * `DataSource`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-project` (`projectId`), `by-environment` (`environmentId`)
  * `DataSourceRun`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-data-source` (`dataSourceId`)
  * `SubscriptionTarget`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-environment` (`environmentId`), `by-project` (`projectId`)
  * `SubscriptionRequest`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-approver-project` (`approverProjectId`), `by-requester-project` (`requesterProjectId`)
  * `Subscription`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-listing` (`subscribedListingId`), `by-owning-project` (`owningProjectId`), `by-approver-project` (`approverProjectId`)
  * `SubscriptionGrant`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-subscription` (`subscriptionId`), `by-target` (`subscriptionTargetId`), `by-environment` (`environmentId`)
  * `IdempotencyRecord`: Partition Key `tokenKey`, TTL attribute `expiresAt` (24-hour protocol-level `clientToken` idempotency store)
  * `Notification`: Partition Key `id`, GSI `by-domain` (`domainIdentifier`) — domain events & async control-plane task notifications
* **Amazon SQS (Async Control Plane)**:
  * `AsyncControlPlaneDLQ`: Dead-letter queue (`14-day` retention)
  * `AsyncControlPlaneQueue`: Main task queue (`visibilityTimeout: 180s`, `maxReceiveCount: 3` → DLQ)
* **AWS Lambda Functions**:
  * **API Dispatcher (`AppHandler`)**:
    * Runtime: `JAVA_17`, Handler: `com.example.handler.EnvironmentDispatcher::handleRequest`
    * Code Asset: `../AWS-Datazone-Service/target/aws-datazone-api-1.0-SNAPSHOT.jar`
    * Environment Variables: `DOMAIN_TABLE_NAME`, `PROJ_TABLE_NAME`, `ENV_PROFILE_TABLE_NAME`, `ENV_TABLE_NAME`, `ASSET_TABLE_NAME`, `DATA_SOURCE_TABLE_NAME`, `DATA_SOURCE_RUN_TABLE_NAME`, `SUBSCRIPTION_TARGET_TABLE_NAME`, `SUBSCRIPTION_REQUEST_TABLE_NAME`, `SUBSCRIPTION_TABLE_NAME`, `SUBSCRIPTION_GRANT_TABLE_NAME`, `USER_PROFILE_TABLE_NAME`, `PROJECT_MEMBERSHIP_TABLE_NAME`, `DOMAIN_UNIT_TABLE_NAME`, `FORM_TYPE_TABLE_NAME`, `ASSET_TYPE_TABLE_NAME`, `GLOSSARY_TABLE_NAME`, `GLOSSARY_TERM_TABLE_NAME`, `DATA_PRODUCT_TABLE_NAME`, `ASSET_FILTER_TABLE_NAME`, `IDEMPOTENCY_TABLE_NAME`, `NOTIFICATION_TABLE_NAME`, `ASYNC_TASK_QUEUE_URL`, `AUTH_MODE` (`SIGV4_STRICT` in `prod`, `HYBRID` otherwise), `STAGE`, `AWS_ACCOUNT_ID`
  * **Async Control-Plane Worker (`AsyncWorkerHandler`)**:
    * Runtime: `JAVA_17`, Handler: `com.example.handler.AsyncControlPlaneWorker::handleRequest`, Timeout: `60s`, Memory: `1024 MB`
    * Event Source: `SqsEventSource(AsyncControlPlaneQueue, batchSize: 10, reportBatchItemFailures: true)`
    * Least-privilege DynamoDB grants on `Environment`, `Project`, `DataSource`, `DataSourceRun`, `Asset`, `Subscription`, `SubscriptionGrant`, and `Notification` tables.
* **API Gateway (Spec-First: Smithy 2.0 + IAM SigV4 → OpenAPI 3.0 → `SpecRestApi`)**:
  * Driven directly by the Smithy-generated OpenAPI spec (`../AWS-Datazone-Service/target/smithy/openapi/openapi/DataZoneService.openapi.json`) via `apigw.SpecRestApi` (`ApiDefinition.fromInline`), with **AWS IAM SigV4 authentication** (`x-amazon-apigateway-authtype: awsSigv4`) enabled on all 97 API routes, unauthenticated CORS `OPTIONS` mock preflight integrations, `${AppHandlerArn}` bound via CloudFormation `Fn::Sub`, and detailed CloudWatch metrics (`metricsEnabled: true`).
  * Provisions an attachable IAM Managed Policy (`DataZoneApiInvokePolicy`, exported as `SigV4InvokePolicyArn`) granting `execute-api:Invoke` on `/v2/*` for IAM users and assumed roles.
  * Uses a **single wildcard `AWS::Lambda::Permission`** (`api.arnForExecuteApi('*', '/*', '*')`) to avoid AWS Lambda's 20 KB resource-based policy size limit.
  * Adding new `/v2` APIs only requires updating `smithy/model/*.smithy` and Java handlers (no manual CDK route edits); all **97** DataZone endpoints are first-class API Gateway routes:
    * **Domain**: `POST/GET /v2/domains`, `GET/PUT/DELETE /v2/domains/{domainIdentifier}`
    * **DomainUnit & EntityOwner**: `POST/GET .../domain-units`, `GET/PUT/DELETE .../domain-units/{identifier}`, `POST .../entities/{entityType}/{entityIdentifier}/addOwner|removeOwner`, `GET .../owners`
    * **UserProfile**: `POST .../user-profiles`, `GET/PUT .../user-profiles/{userIdentifier}`, `POST .../search-user-profiles`
    * **Project & Membership**: `POST/GET /v2/domains/{domainIdentifier}/projects`, `GET/PATCH/DELETE .../projects/{identifier}`, `POST .../createMembership|deleteMembership`, `GET .../memberships`
    * **EnvironmentProfile**: `POST/GET .../environment-profiles`, `GET/PUT/DELETE .../environment-profiles/{identifier}`
    * **Environment**: `POST/GET .../environments`, `GET/PATCH/DELETE .../environments/{identifier}`
    * **SubscriptionTarget**: `POST/GET .../environments/{identifier}/subscription-targets`, `GET/PATCH/DELETE .../subscription-targets/{targetIdentifier}`
    * **Asset, AssetFilter, DataProduct & Search**: `POST .../assets`, `GET/DELETE .../assets/{identifier}`, `POST .../assets/{identifier}/revisions`, `POST/GET .../assets/{assetIdentifier}/filters`, `GET/PATCH/DELETE .../assets/{assetIdentifier}/filters/{identifier}`, `POST .../data-products`, `GET/DELETE .../data-products/{identifier}`, `POST/GET .../data-products/{identifier}/revisions`, `POST .../search`
    * **FormType, AssetType & SearchTypes**: `POST .../form-types`, `GET/DELETE .../form-types/{formTypeIdentifier}`, `POST .../asset-types`, `GET/DELETE .../asset-types/{identifier}`, `POST .../types-search`
    * **Glossary & GlossaryTerm**: `POST .../glossaries`, `GET/PATCH/DELETE .../glossaries/{identifier}`, `POST .../glossary-terms`, `GET/PATCH/DELETE .../glossary-terms/{identifier}`
    * **Listing**: `POST .../listings/change-set`, `POST .../listings/search`, `GET .../listings/{identifier}`
    * **DataSource & Run**: `POST/GET .../data-sources`, `GET/PATCH/DELETE .../data-sources/{identifier}`, `POST/GET .../data-sources/{identifier}/runs`, `GET .../data-source-runs/{identifier}`
    * **SubscriptionRequest**: `POST/GET .../subscription-requests`, `GET/PATCH/DELETE .../subscription-requests/{identifier}`, `PUT .../accept`, `PUT .../reject`
    * **Subscription**: `GET .../subscriptions`, `PUT .../subscriptions/{identifier}/cancel`, `PUT .../subscriptions/{identifier}/revoke`
    * **SubscriptionGrant**: `POST/GET .../subscription-grants`, `GET/DELETE .../subscription-grants/{identifier}`, `PATCH .../subscription-grants/{identifier}/status/{assetIdentifier}`
    * **Notification**: `GET /v2/domains/{domainIdentifier}/notifications`

## Setup & Deploy

1. **Prerequisites**: Build the Java backend Fat Jar and Smithy OpenAPI spec first.
   ```bash
   cd ../AWS-Datazone-Service
   mvn clean package
   ```

2. **Install Dependencies**:
   ```bash
   cd ../AWS-Datazone-Service-CDK
   npm install
   ```

3. **Build / Type-Check & Synthesize**:
   ```bash
   npm run build
   npx cdk synth
   ```

4. **Deploy**:
   ```bash
   npx cdk deploy                                  # default stage: personal (AUTH_MODE=HYBRID)
   npx cdk deploy -c stage=dev -c authMode=SIGV4_STRICT
   npx cdk deploy -c stage=prod                    # defaults to AUTH_MODE=SIGV4_STRICT
   ```
