# AWS Datazone Service - TypeScript CDK Infrastructure

该目录包含使用 AWS CDK (TypeScript) 定义的云基础设施代码。它负责配置 API Gateway、Lambda 函数、DynamoDB 表以及它们之间的权限和环境变量。

## Architecture & Resources

* **DynamoDB Tables** (PAY_PER_REQUEST, PITR enabled):
  * `Domain`: Partition Key `id`
  * `Project`: Partition Key `id`, GSI `by-domain` (`domainId`)
  * `EnvironmentProfile`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-project` (`projectId`)
  * `Environment`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-project` (`projectId`), `by-profile` (`environmentProfileId`)
  * `Asset`: Composite Key `id` + `revisionKey` (`LATEST` / `REV#<n>`), GSIs `by-domain` (`domainId` + `revisionKey`), `by-project` (`owningProjectId` + `revisionKey`), `by-external-id` (`externalIdKey` + `revisionKey`)
  * `DataSource`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-project` (`projectId`), `by-environment` (`environmentId`)
  * `DataSourceRun`: Partition Key `id`, GSIs `by-domain` (`domainId`), `by-data-source` (`dataSourceId`)
* **AWS Lambda**:
  * Runtime: `JAVA_17`
  * Handler: `com.example.handler.EnvironmentDispatcher::handleRequest`
  * Code Asset: `../AWS-Datazone-Service/target/aws-datazone-api-1.0-SNAPSHOT.jar`
  * Environment Variables: `DOMAIN_TABLE_NAME`, `PROJ_TABLE_NAME`, `ENV_PROFILE_TABLE_NAME`, `ENV_TABLE_NAME`, `ASSET_TABLE_NAME`, `DATA_SOURCE_TABLE_NAME`, `DATA_SOURCE_RUN_TABLE_NAME`, `STAGE`, `AWS_ACCOUNT_ID`
* **API Gateway (REST API - `/v2` prefix, aligned with AWS DataZone API)**:
  * **Domain**:
    * `POST /v2/domains` (CreateDomain) & `GET /v2/domains` (ListDomains)
    * `GET /v2/domains/{domainIdentifier}` (GetDomain), `PUT /v2/domains/{domainIdentifier}` (UpdateDomain), `DELETE /v2/domains/{domainIdentifier}` (DeleteDomain)
  * **Project**:
    * `POST /v2/domains/{domainIdentifier}/projects` (CreateProject) & `GET /v2/domains/{domainIdentifier}/projects` (ListProjects)
    * `GET /v2/domains/{domainIdentifier}/projects/{identifier}` (GetProject), `PATCH /v2/domains/{domainIdentifier}/projects/{identifier}` (UpdateProject), `DELETE /v2/domains/{domainIdentifier}/projects/{identifier}` (DeleteProject)
  * **EnvironmentProfile**:
    * `POST /v2/domains/{domainIdentifier}/environment-profiles` (CreateEnvironmentProfile) & `GET /v2/domains/{domainIdentifier}/environment-profiles` (ListEnvironmentProfiles)
    * `GET /v2/domains/{domainIdentifier}/environment-profiles/{identifier}` (GetEnvironmentProfile), `PUT /v2/domains/{domainIdentifier}/environment-profiles/{identifier}` (UpdateEnvironmentProfile), `DELETE /v2/domains/{domainIdentifier}/environment-profiles/{identifier}` (DeleteEnvironmentProfile)
  * **Environment**:
    * `POST /v2/domains/{domainIdentifier}/environments` (CreateEnvironment) & `GET /v2/domains/{domainIdentifier}/environments` (ListEnvironments)
    * `GET /v2/domains/{domainIdentifier}/environments/{identifier}` (GetEnvironment), `PATCH /v2/domains/{domainIdentifier}/environments/{identifier}` (UpdateEnvironment), `DELETE /v2/domains/{domainIdentifier}/environments/{identifier}` (DeleteEnvironment)
  * **Asset / Listing / Search**:
    * `POST /v2/domains/{domainIdentifier}/assets` (CreateAsset)
    * `GET /v2/domains/{domainIdentifier}/assets/{identifier}` (GetAsset, supports `?revision=`)
    * `DELETE /v2/domains/{domainIdentifier}/assets/{identifier}` (DeleteAsset)
    * `POST /v2/domains/{domainIdentifier}/assets/{identifier}/revisions` (CreateAssetRevision)
    * `POST /v2/domains/{domainIdentifier}/listings/change-set` (CreateListingChangeSet)
    * `POST /v2/domains/{domainIdentifier}/search` (Search)
  * **DataSource / DataSourceRun**:
    * `POST /v2/domains/{domainIdentifier}/data-sources` (CreateDataSource) & `GET /v2/domains/{domainIdentifier}/data-sources` (ListDataSources)
    * `GET /v2/domains/{domainIdentifier}/data-sources/{identifier}` (GetDataSource), `PATCH /v2/domains/{domainIdentifier}/data-sources/{identifier}` (UpdateDataSource), `DELETE /v2/domains/{domainIdentifier}/data-sources/{identifier}` (DeleteDataSource)
    * `POST /v2/domains/{domainIdentifier}/data-sources/{identifier}/runs` (StartDataSourceRun) & `GET /v2/domains/{domainIdentifier}/data-sources/{identifier}/runs` (ListDataSourceRuns)
    * `GET /v2/domains/{domainIdentifier}/data-source-runs/{identifier}` (GetDataSourceRun)

> 注意：API Gateway 不允许在同一父资源下声明两个不同的动态路径参数，因此 `/v2/domains/{domainIdentifier}` 与 `/v2/domains/{domainIdentifier}/data-sources/{identifier}` 分别被单资源接口与嵌套子路由统一复用。

## Setup & Deploy

1. **Prerequisites**: Ensure the Java backend Fat Jar is built.
   ```bash
   cd ../AWS-Datazone-Service
   mvn clean package
   ```

2. **Install Dependencies**:
   ```bash
   cd ../AWS-Datazone-Service-CDK
   npm install
   ```

3. **Build / Type-Check**:
   ```bash
   npm run build
   ```

4. **Synthesize CloudFormation Template**:
   ```bash
   npx cdk synth
   ```

5. **Deploy to `personal` stage (default)**:
   ```bash
   npx cdk deploy
   ```

6. **Deploy to specific stage (e.g. `dev`, `prod`)**:
   ```bash
   npx cdk deploy -c stage=dev
   ```
