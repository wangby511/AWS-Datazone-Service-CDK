import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigw from 'aws-cdk-lib/aws-apigateway';

const GSI_BY_DOMAIN = 'by-domain';
const GSI_BY_PROJECT = 'by-project';
const GSI_BY_PROFILE = 'by-profile';
const GSI_BY_ENVIRONMENT = 'by-environment';
const GSI_BY_EXTERNAL_ID = 'by-external-id';
const GSI_BY_DATA_SOURCE = 'by-data-source';
const DEFAULT_STAGE = 'personal';

// 指向 Java 项目构建出的 Fat Jar
const HANDLER_JAR_PATH = '../AWS-Datazone-Service/target/aws-datazone-api-1.0-SNAPSHOT.jar';
const HANDLER_CLASS = 'com.example.handler.EnvironmentDispatcher::handleRequest';

export interface InfrastructureStackProps extends cdk.StackProps {
  readonly stage?: string;
}

export class InfrastructureStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: InfrastructureStackProps) {
    super(scope, id, props);

    const stage = props?.stage ?? DEFAULT_STAGE;

    // ============================================================
    // 1. DynamoDB Tables (PITR Enabled)
    // ============================================================

    // Domain Table
    const domainTable = new dynamodb.Table(this, 'Domain', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });

    // Project Table
    const projectTable = new dynamodb.Table(this, 'Project', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    projectTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // EnvironmentProfile Table
    const envProfileTable = new dynamodb.Table(this, 'EnvironmentProfile', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    envProfileTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    envProfileTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_PROJECT,
      partitionKey: { name: 'projectId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // Environment Table
    const environmentTable = new dynamodb.Table(this, 'Environment', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    environmentTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    environmentTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_PROJECT,
      partitionKey: { name: 'projectId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    environmentTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_PROFILE,
      partitionKey: { name: 'environmentProfileId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // Asset Table (Composite key: id + revisionKey for LATEST & immutable REV#<n>)
    const assetTable = new dynamodb.Table(this, 'Asset', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'revisionKey', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    assetTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'revisionKey', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    assetTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_PROJECT,
      partitionKey: { name: 'owningProjectId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'revisionKey', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    assetTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_EXTERNAL_ID,
      partitionKey: { name: 'externalIdKey', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'revisionKey', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // DataSource Table
    const dataSourceTable = new dynamodb.Table(this, 'DataSource', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    dataSourceTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    dataSourceTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_PROJECT,
      partitionKey: { name: 'projectId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    dataSourceTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_ENVIRONMENT,
      partitionKey: { name: 'environmentId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // DataSourceRun Table
    const dataSourceRunTable = new dynamodb.Table(this, 'DataSourceRun', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    dataSourceRunTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    dataSourceRunTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DATA_SOURCE,
      partitionKey: { name: 'dataSourceId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // ============================================================
    // 2. Lambda Function
    // ============================================================

    const handler = new lambda.Function(this, 'AppHandler', {
      runtime: lambda.Runtime.JAVA_17,
      code: lambda.Code.fromAsset(HANDLER_JAR_PATH),
      handler: HANDLER_CLASS,
      timeout: cdk.Duration.seconds(30),
      memorySize: 1024,
      environment: {
        'DOMAIN_TABLE_NAME': domainTable.tableName,
        'PROJ_TABLE_NAME': projectTable.tableName,
        'ENV_PROFILE_TABLE_NAME': envProfileTable.tableName,
        'ENV_TABLE_NAME': environmentTable.tableName,
        'ASSET_TABLE_NAME': assetTable.tableName,
        'DATA_SOURCE_TABLE_NAME': dataSourceTable.tableName,
        'DATA_SOURCE_RUN_TABLE_NAME': dataSourceRunTable.tableName,
        'STAGE': stage,
        'AWS_ACCOUNT_ID': this.account,
      },
    });

    domainTable.grantReadWriteData(handler);
    projectTable.grantReadWriteData(handler);
    envProfileTable.grantReadWriteData(handler);
    environmentTable.grantReadWriteData(handler);
    assetTable.grantReadWriteData(handler);
    dataSourceTable.grantReadWriteData(handler);
    dataSourceRunTable.grantReadWriteData(handler);

    // ============================================================
    // 3. API Gateway (RESTful Configuration - /v2 prefix)
    // ============================================================

    const api = new apigw.RestApi(this, 'DatazoneServiceApi', {
      restApiName: `AWS Datazone Service`,
      description: `DataZone API deployed to ${stage}`,
      deployOptions: {
        stageName: stage,
      },
      defaultCorsPreflightOptions: {
        allowOrigins: apigw.Cors.ALL_ORIGINS,
        allowMethods: apigw.Cors.ALL_METHODS,
      },
    });

    const integration = new apigw.LambdaIntegration(handler);
    const v2Resource = api.root.addResource('v2');

    // --- Domain API Endpoints (/v2/domains) ---
    const domainsResource = v2Resource.addResource('domains');
    domainsResource.addMethod('POST', integration);
    domainsResource.addMethod('GET', integration);

    // API Gateway does not allow sibling variable path parts under /v2/domains,
    // so {domainIdentifier} is shared by single-Domain and all nested routes.
    const domainIdentifierResource = domainsResource.addResource('{domainIdentifier}');
    domainIdentifierResource.addMethod('GET', integration);
    domainIdentifierResource.addMethod('PUT', integration);
    domainIdentifierResource.addMethod('DELETE', integration);

    // --- Project API Endpoints (/v2/domains/{domainIdentifier}/projects) ---
    const projectsResource = domainIdentifierResource.addResource('projects');
    projectsResource.addMethod('POST', integration);
    projectsResource.addMethod('GET', integration);

    const projectIdResource = projectsResource.addResource('{identifier}');
    projectIdResource.addMethod('GET', integration);
    projectIdResource.addMethod('PATCH', integration);
    projectIdResource.addMethod('DELETE', integration);

    // --- EnvironmentProfile API Endpoints (/v2/domains/{domainIdentifier}/environment-profiles) ---
    const envProfilesResource = domainIdentifierResource.addResource('environment-profiles');
    envProfilesResource.addMethod('POST', integration);
    envProfilesResource.addMethod('GET', integration);

    const envProfileIdResource = envProfilesResource.addResource('{identifier}');
    envProfileIdResource.addMethod('GET', integration);
    envProfileIdResource.addMethod('PUT', integration);
    envProfileIdResource.addMethod('DELETE', integration);

    // --- Environment API Endpoints (/v2/domains/{domainIdentifier}/environments) ---
    const environmentsResource = domainIdentifierResource.addResource('environments');
    environmentsResource.addMethod('POST', integration);
    environmentsResource.addMethod('GET', integration);

    const environmentIdResource = environmentsResource.addResource('{identifier}');
    environmentIdResource.addMethod('GET', integration);
    environmentIdResource.addMethod('PATCH', integration);
    environmentIdResource.addMethod('DELETE', integration);

    // --- Asset API Endpoints (/v2/domains/{domainIdentifier}/assets) ---
    const assetsResource = domainIdentifierResource.addResource('assets');
    assetsResource.addMethod('POST', integration);

    const assetIdResource = assetsResource.addResource('{identifier}');
    assetIdResource.addMethod('GET', integration);
    assetIdResource.addMethod('DELETE', integration);

    const assetRevisionsResource = assetIdResource.addResource('revisions');
    assetRevisionsResource.addMethod('POST', integration);

    // --- Listing Change Set Endpoint (/v2/domains/{domainIdentifier}/listings/change-set) ---
    const listingsResource = domainIdentifierResource.addResource('listings');
    const listingChangeSetResource = listingsResource.addResource('change-set');
    listingChangeSetResource.addMethod('POST', integration);

    // --- Search Endpoint (/v2/domains/{domainIdentifier}/search) ---
    const searchResource = domainIdentifierResource.addResource('search');
    searchResource.addMethod('POST', integration);

    // --- DataSource & DataSourceRun Endpoints (/v2/domains/{domainIdentifier}/data-sources & /data-source-runs) ---
    const dataSourcesResource = domainIdentifierResource.addResource('data-sources');
    dataSourcesResource.addMethod('POST', integration);
    dataSourcesResource.addMethod('GET', integration);

    // Reuse {identifier} under /data-sources for both single DataSource and nested /runs routes
    const dataSourceIdResource = dataSourcesResource.addResource('{identifier}');
    dataSourceIdResource.addMethod('GET', integration);
    dataSourceIdResource.addMethod('PATCH', integration);
    dataSourceIdResource.addMethod('DELETE', integration);

    const dataSourceRunsNestedResource = dataSourceIdResource.addResource('runs');
    dataSourceRunsNestedResource.addMethod('POST', integration);
    dataSourceRunsNestedResource.addMethod('GET', integration);

    const dataSourceRunsResource = domainIdentifierResource.addResource('data-source-runs');
    const dataSourceRunIdResource = dataSourceRunsResource.addResource('{identifier}');
    dataSourceRunIdResource.addMethod('GET', integration);

    // ============================================================
    // 4. Outputs
    // ============================================================

    new cdk.CfnOutput(this, 'ApiUrl', {
      value: api.url,
      description: 'The URL for the deployed API Gateway',
    });

    new cdk.CfnOutput(this, 'DeployedStage', {
      value: stage,
      description: 'Current Deployment Stage',
    });
  }
}
