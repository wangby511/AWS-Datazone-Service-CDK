# AWS Datazone Service - TypeScript CDK Infrastructure

该目录包含使用 AWS CDK (TypeScript) 定义的云基础设施代码。它负责配置 API Gateway、Lambda 函数、DynamoDB 表以及它们之间的权限和环境变量。

## Architecture & Resources

* **DynamoDB Tables** (PAY_PER_REQUEST, PITR enabled):
  * `Domain`: Partition Key `id`
  * `Project`: Partition Key `id`, GSI `by-domain` (Partition Key `domainId`)
* **AWS Lambda**:
  * Runtime: `JAVA_17`
  * Handler: `com.example.handler.EnvironmentDispatcher::handleRequest`
  * Code Asset: `../AWS-Datazone-Service/target/aws-datazone-api-1.0-SNAPSHOT.jar`
* **API Gateway (REST API - `/v2` prefix, aligned with AWS DataZone API)**:
  * `POST /v2/domains` (CreateDomain) & `GET /v2/domains` (ListDomains)
  * `GET /v2/domains/{domainIdentifier}` (GetDomain), `PUT /v2/domains/{domainIdentifier}` (UpdateDomain), `DELETE /v2/domains/{domainIdentifier}` (DeleteDomain)
  * `POST /v2/domains/{domainIdentifier}/projects` (CreateProject) & `GET /v2/domains/{domainIdentifier}/projects` (ListProjects)
  * `GET /v2/domains/{domainIdentifier}/projects/{identifier}` (GetProject), `PATCH /v2/domains/{domainIdentifier}/projects/{identifier}` (UpdateProject), `DELETE /v2/domains/{domainIdentifier}/projects/{identifier}` (DeleteProject)

> 注意：API Gateway 不允许在同一父资源 `/v2/domains` 下声明两个不同的动态路径参数，因此单个 Domain 接口与嵌套 Project 接口统一复用 `{domainIdentifier}` 路径参数。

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

4. **Deploy to `personal` stage (default)**:
   ```bash
   npx cdk deploy
   ```

5. **Deploy to specific stage (e.g. `dev`, `prod`)**:
   ```bash
   npx cdk deploy -c stage=dev
   ```
