import * as fs from 'fs';
import * as path from 'path';
import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as lambdaEventSources from 'aws-cdk-lib/aws-lambda-event-sources';
import * as apigw from 'aws-cdk-lib/aws-apigateway';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as sqs from 'aws-cdk-lib/aws-sqs';

const GSI_BY_DOMAIN = 'by-domain';
const GSI_BY_PROJECT = 'by-project';
const GSI_BY_PROFILE = 'by-profile';
const GSI_BY_ENVIRONMENT = 'by-environment';
const GSI_BY_EXTERNAL_ID = 'by-external-id';
const GSI_BY_LISTING_ID = 'by-listing-id';
const GSI_BY_DATA_SOURCE = 'by-data-source';
const GSI_BY_APPROVER_PROJECT = 'by-approver-project';
const GSI_BY_REQUESTER_PROJECT = 'by-requester-project';
const GSI_BY_OWNING_PROJECT = 'by-owning-project';
const GSI_BY_LISTING = 'by-listing';
const GSI_BY_SUBSCRIPTION = 'by-subscription';
const GSI_BY_TARGET = 'by-target';
const GSI_BY_DOMAIN_UNIT = 'by-domain-unit';
const GSI_BY_USER_KEY = 'by-user-key';
const GSI_BY_MEMBER = 'by-member';
const GSI_BY_PARENT = 'by-parent';
const GSI_BY_GLOSSARY = 'by-glossary';
const GSI_BY_ASSET = 'by-asset';
const DEFAULT_STAGE = 'personal';

// 指向 Java 项目构建出的 Fat Jar 与 Smithy 自动生成的 OpenAPI (API Gateway) 契约
const HANDLER_JAR_PATH = '../AWS-Datazone-Service/target/aws-datazone-api-1.0-SNAPSHOT.jar';
const OPENAPI_SPEC_PATH = path.resolve(
  __dirname,
  '../../AWS-Datazone-Service/target/smithy/openapi/openapi/DataZoneService.openapi.json'
);
const HANDLER_CLASS = 'com.example.handler.EnvironmentDispatcher::handleRequest';
const ASYNC_WORKER_CLASS = 'com.example.handler.AsyncControlPlaneWorker::handleRequest';

export interface InfrastructureStackProps extends cdk.StackProps {
  readonly stage?: string;
  readonly authMode?: 'HYBRID' | 'SIGV4_STRICT';
}

export class InfrastructureStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: InfrastructureStackProps) {
    super(scope, id, props);

    const stage = props?.stage ?? DEFAULT_STAGE;
    const authMode = props?.authMode ?? (stage === 'prod' ? 'SIGV4_STRICT' : 'HYBRID');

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
    projectTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN_UNIT,
      partitionKey: { name: 'domainUnitId', type: dynamodb.AttributeType.STRING },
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
    assetTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_LISTING_ID,
      partitionKey: { name: 'listingId', type: dynamodb.AttributeType.STRING },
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

    // SubscriptionTarget Table
    const subscriptionTargetTable = new dynamodb.Table(this, 'SubscriptionTarget', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    subscriptionTargetTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    subscriptionTargetTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_ENVIRONMENT,
      partitionKey: { name: 'environmentId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    subscriptionTargetTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_PROJECT,
      partitionKey: { name: 'projectId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // SubscriptionRequest Table
    const subscriptionRequestTable = new dynamodb.Table(this, 'SubscriptionRequest', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    subscriptionRequestTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    subscriptionRequestTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_APPROVER_PROJECT,
      partitionKey: { name: 'approverProjectId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    subscriptionRequestTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_REQUESTER_PROJECT,
      partitionKey: { name: 'requesterProjectId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // Subscription Table
    const subscriptionTable = new dynamodb.Table(this, 'Subscription', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    subscriptionTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    subscriptionTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_LISTING,
      partitionKey: { name: 'subscribedListingId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    subscriptionTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_OWNING_PROJECT,
      partitionKey: { name: 'owningProjectId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    subscriptionTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_APPROVER_PROJECT,
      partitionKey: { name: 'approverProjectId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // SubscriptionGrant Table
    const subscriptionGrantTable = new dynamodb.Table(this, 'SubscriptionGrant', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    subscriptionGrantTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    subscriptionGrantTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_SUBSCRIPTION,
      partitionKey: { name: 'subscriptionId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    subscriptionGrantTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_TARGET,
      partitionKey: { name: 'subscriptionTargetId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    subscriptionGrantTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_ENVIRONMENT,
      partitionKey: { name: 'environmentId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // UserProfile Table
    const userProfileTable = new dynamodb.Table(this, 'UserProfile', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    userProfileTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    userProfileTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_USER_KEY,
      partitionKey: { name: 'userKey', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // ProjectMembership Table (Composite key: projectId + memberKey)
    const projectMembershipTable = new dynamodb.Table(this, 'ProjectMembership', {
      partitionKey: { name: 'projectId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'memberKey', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    projectMembershipTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    projectMembershipTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_MEMBER,
      partitionKey: { name: 'memberKey', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // DomainUnit Table
    const domainUnitTable = new dynamodb.Table(this, 'DomainUnit', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    domainUnitTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    domainUnitTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_PARENT,
      partitionKey: { name: 'parentDomainUnitId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // FormType Table (Composite key: typeKey + revisionKey)
    const formTypeTable = new dynamodb.Table(this, 'FormType', {
      partitionKey: { name: 'typeKey', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'revisionKey', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    formTypeTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'revisionKey', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    formTypeTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_PROJECT,
      partitionKey: { name: 'owningProjectId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'revisionKey', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // AssetType Table (Composite key: typeKey + revisionKey)
    const assetTypeTable = new dynamodb.Table(this, 'AssetType', {
      partitionKey: { name: 'typeKey', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'revisionKey', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    assetTypeTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'revisionKey', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    assetTypeTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_PROJECT,
      partitionKey: { name: 'owningProjectId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'revisionKey', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // Glossary Table
    const glossaryTable = new dynamodb.Table(this, 'Glossary', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    glossaryTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    glossaryTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_PROJECT,
      partitionKey: { name: 'owningProjectId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // GlossaryTerm Table
    const glossaryTermTable = new dynamodb.Table(this, 'GlossaryTerm', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    glossaryTermTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    glossaryTermTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_GLOSSARY,
      partitionKey: { name: 'glossaryId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // DataProduct Table (Composite key: id + revisionKey)
    const dataProductTable = new dynamodb.Table(this, 'DataProduct', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'revisionKey', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    dataProductTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'revisionKey', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    dataProductTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_PROJECT,
      partitionKey: { name: 'owningProjectId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'revisionKey', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    dataProductTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_LISTING_ID,
      partitionKey: { name: 'listingId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'revisionKey', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // AssetFilter Table
    const assetFilterTable = new dynamodb.Table(this, 'AssetFilter', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    assetFilterTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    assetFilterTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_ASSET,
      partitionKey: { name: 'assetId', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // IdempotencyRecord Table (protocol-level clientToken deduplication with 24h DynamoDB TTL)
    const idempotencyTable = new dynamodb.Table(this, 'IdempotencyRecord', {
      partitionKey: { name: 'tokenKey', type: dynamodb.AttributeType.STRING },
      timeToLiveAttribute: 'expiresAt',
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // Notification Table (domain events & async control-plane task notifications)
    const notificationTable = new dynamodb.Table(this, 'Notification', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });
    notificationTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainIdentifier', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // ============================================================
    // 2. Async Control Plane SQS Queues (Main + DLQ)
    // ============================================================

    const asyncDlq = new sqs.Queue(this, 'AsyncControlPlaneDLQ', {
      retentionPeriod: cdk.Duration.days(14),
    });

    const asyncQueue = new sqs.Queue(this, 'AsyncControlPlaneQueue', {
      visibilityTimeout: cdk.Duration.seconds(180),
      deadLetterQueue: {
        queue: asyncDlq,
        maxReceiveCount: 3,
      },
    });

    // ============================================================
    // 3. Lambda Functions (API Dispatcher + Async Control-Plane Worker)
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
        'SUBSCRIPTION_TARGET_TABLE_NAME': subscriptionTargetTable.tableName,
        'SUBSCRIPTION_REQUEST_TABLE_NAME': subscriptionRequestTable.tableName,
        'SUBSCRIPTION_TABLE_NAME': subscriptionTable.tableName,
        'SUBSCRIPTION_GRANT_TABLE_NAME': subscriptionGrantTable.tableName,
        'USER_PROFILE_TABLE_NAME': userProfileTable.tableName,
        'PROJECT_MEMBERSHIP_TABLE_NAME': projectMembershipTable.tableName,
        'DOMAIN_UNIT_TABLE_NAME': domainUnitTable.tableName,
        'FORM_TYPE_TABLE_NAME': formTypeTable.tableName,
        'ASSET_TYPE_TABLE_NAME': assetTypeTable.tableName,
        'GLOSSARY_TABLE_NAME': glossaryTable.tableName,
        'GLOSSARY_TERM_TABLE_NAME': glossaryTermTable.tableName,
        'DATA_PRODUCT_TABLE_NAME': dataProductTable.tableName,
        'ASSET_FILTER_TABLE_NAME': assetFilterTable.tableName,
        'IDEMPOTENCY_TABLE_NAME': idempotencyTable.tableName,
        'NOTIFICATION_TABLE_NAME': notificationTable.tableName,
        'ASYNC_TASK_QUEUE_URL': asyncQueue.queueUrl,
        'AUTH_MODE': authMode,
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
    subscriptionTargetTable.grantReadWriteData(handler);
    subscriptionRequestTable.grantReadWriteData(handler);
    subscriptionTable.grantReadWriteData(handler);
    subscriptionGrantTable.grantReadWriteData(handler);
    userProfileTable.grantReadWriteData(handler);
    projectMembershipTable.grantReadWriteData(handler);
    domainUnitTable.grantReadWriteData(handler);
    formTypeTable.grantReadWriteData(handler);
    assetTypeTable.grantReadWriteData(handler);
    glossaryTable.grantReadWriteData(handler);
    glossaryTermTable.grantReadWriteData(handler);
    dataProductTable.grantReadWriteData(handler);
    assetFilterTable.grantReadWriteData(handler);
    idempotencyTable.grantReadWriteData(handler);
    notificationTable.grantReadWriteData(handler);
    asyncQueue.grantSendMessages(handler);

    // Background Worker Lambda consuming SQS tasks with partial batch failure reporting
    const asyncWorker = new lambda.Function(this, 'AsyncWorkerHandler', {
      runtime: lambda.Runtime.JAVA_17,
      code: lambda.Code.fromAsset(HANDLER_JAR_PATH),
      handler: ASYNC_WORKER_CLASS,
      timeout: cdk.Duration.seconds(60),
      memorySize: 1024,
      environment: {
        'ENV_TABLE_NAME': environmentTable.tableName,
        'PROJ_TABLE_NAME': projectTable.tableName,
        'DATA_SOURCE_TABLE_NAME': dataSourceTable.tableName,
        'DATA_SOURCE_RUN_TABLE_NAME': dataSourceRunTable.tableName,
        'ASSET_TABLE_NAME': assetTable.tableName,
        'SUBSCRIPTION_TABLE_NAME': subscriptionTable.tableName,
        'SUBSCRIPTION_GRANT_TABLE_NAME': subscriptionGrantTable.tableName,
        'NOTIFICATION_TABLE_NAME': notificationTable.tableName,
        'STAGE': stage,
        'AWS_ACCOUNT_ID': this.account,
      },
    });

    environmentTable.grantReadWriteData(asyncWorker);
    projectTable.grantReadData(asyncWorker);
    dataSourceTable.grantReadWriteData(asyncWorker);
    dataSourceRunTable.grantReadWriteData(asyncWorker);
    assetTable.grantReadWriteData(asyncWorker);
    subscriptionTable.grantReadData(asyncWorker);
    subscriptionGrantTable.grantReadWriteData(asyncWorker);
    notificationTable.grantReadWriteData(asyncWorker);

    asyncWorker.addEventSource(
      new lambdaEventSources.SqsEventSource(asyncQueue, {
        batchSize: 10,
        reportBatchItemFailures: true,
      })
    );

    // ============================================================
    // 4. API Gateway (Spec-First: Smithy -> OpenAPI -> SpecRestApi)
    // ============================================================

    if (!fs.existsSync(OPENAPI_SPEC_PATH)) {
      throw new Error(
        `Smithy OpenAPI spec not found at ${OPENAPI_SPEC_PATH}. Run 'mvn clean package' in AWS-Datazone-Service first.`
      );
    }

    const openApiSpec = JSON.parse(fs.readFileSync(OPENAPI_SPEC_PATH, 'utf8'));

    // Bind Smithy's ${AppHandlerArn} placeholder in every x-amazon-apigateway-integration.uri
    // to CloudFormation Fn::Sub referencing the deployed Lambda Function ARN.
    for (const pathItem of Object.values(openApiSpec.paths as Record<string, Record<string, any>>)) {
      for (const operation of Object.values(pathItem)) {
        const integration = operation?.['x-amazon-apigateway-integration'];
        const uriSub = integration?.uri?.['Fn::Sub'];
        if (typeof uriSub === 'string' && uriSub.includes('${AppHandlerArn}')) {
          integration.uri = cdk.Fn.sub(uriSub, {
            AppHandlerArn: handler.functionArn,
          });
        }
      }
    }

    const api = new apigw.SpecRestApi(this, 'DatazoneServiceApi', {
      restApiName: `AWS Datazone Service`,
      description: `DataZone API deployed to ${stage} (generated from Smithy model)`,
      apiDefinition: apigw.ApiDefinition.fromInline(openApiSpec),
      deployOptions: {
        stageName: stage,
        metricsEnabled: true,
      },
    });

    // Single wildcard invoke permission for the entire API avoids hitting Lambda's 20 KB
    // resource-based policy size limit.
    handler.addPermission('ApiGatewayInvoke', {
      principal: new iam.ServicePrincipal('apigateway.amazonaws.com'),
      sourceArn: api.arnForExecuteApi('*', '/*', '*'),
    });

    // Attachable IAM ManagedPolicy granting SigV4 execute-api:Invoke on all /v2/* DataZone routes
    const sigV4InvokePolicy = new iam.ManagedPolicy(this, 'DataZoneApiInvokePolicy', {
      description: `Allows IAM principals to invoke AWS DataZone SpecRestApi (${stage}) via IAM SigV4`,
      statements: [
        new iam.PolicyStatement({
          effect: iam.Effect.ALLOW,
          actions: ['execute-api:Invoke'],
          resources: [api.arnForExecuteApi('*', '/v2/*', '*')],
        }),
      ],
    });

    // ============================================================
    // 5. Outputs
    // ============================================================

    new cdk.CfnOutput(this, 'ApiUrl', {
      value: api.url,
      description: 'The URL for the deployed API Gateway',
    });

    new cdk.CfnOutput(this, 'DeployedStage', {
      value: stage,
      description: 'Current Deployment Stage',
    });

    new cdk.CfnOutput(this, 'AuthMode', {
      value: authMode,
      description: 'Lambda caller identity enforcement mode (SIGV4_STRICT or HYBRID)',
    });

    new cdk.CfnOutput(this, 'SigV4InvokePolicyArn', {
      value: sigV4InvokePolicy.managedPolicyArn,
      description: 'Attach this ManagedPolicy to IAM Users/Roles to grant SigV4 API invoke access',
    });

    new cdk.CfnOutput(this, 'ApiExecuteArn', {
      value: api.arnForExecuteApi('*', '/v2/*', '*'),
      description: 'Execute-API ARN pattern for IAM SigV4 authorization',
    });

    new cdk.CfnOutput(this, 'AsyncTaskQueueUrl', {
      value: asyncQueue.queueUrl,
      description: 'SQS queue URL for asynchronous control-plane state machine tasks',
    });

    new cdk.CfnOutput(this, 'AsyncTaskDlqUrl', {
      value: asyncDlq.queueUrl,
      description: 'SQS dead-letter queue URL for failed control-plane tasks',
    });

    new cdk.CfnOutput(this, 'AsyncWorkerFunctionName', {
      value: asyncWorker.functionName,
      description: 'Background Worker Lambda function processing async control-plane tasks',
    });
  }
}
