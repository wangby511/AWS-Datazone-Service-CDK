import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigw from 'aws-cdk-lib/aws-apigateway';

const GSI_BY_DOMAIN = 'by-domain';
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
    // 1. DynamoDB Tables (PITR Enabled & Renamed)
    // ============================================================
    
    // Domain Table (Construct ID: 'Domain')
    const domainTable = new dynamodb.Table(this, 'Domain', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY, 
      pointInTimeRecovery: true, 
    });

    // Project Table (Construct ID: 'Project')
    const projectTable = new dynamodb.Table(this, 'Project', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY, 
      pointInTimeRecovery: true, 
    });
    
    // GSI for querying Projects by Domain
    projectTable.addGlobalSecondaryIndex({
      indexName: GSI_BY_DOMAIN,
      partitionKey: { name: 'domainId', type: dynamodb.AttributeType.STRING },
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
        'STAGE': stage,
        'AWS_ACCOUNT_ID': this.account,
      },
    });

    domainTable.grantReadWriteData(handler);
    projectTable.grantReadWriteData(handler);
    projectTable.grant(handler, 'dynamodb:Query', `arn:aws:dynamodb:${this.region}:${this.account}:table/${projectTable.tableName}/index/${GSI_BY_DOMAIN}`);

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
    
    // POST /v2/domains (Create) & GET /v2/domains (List)
    domainsResource.addMethod('POST', integration);
    domainsResource.addMethod('GET', integration);
    
    // API Gateway does not allow sibling variable path parts under /v2/domains,
    // so {domainIdentifier} is shared by single-Domain and nested Project routes.
    const domainIdentifierResource = domainsResource.addResource('{domainIdentifier}');
    // GET /v2/domains/{domainIdentifier} (Get), PUT (Update), DELETE (Delete)
    domainIdentifierResource.addMethod('GET', integration);
    domainIdentifierResource.addMethod('PUT', integration);
    domainIdentifierResource.addMethod('DELETE', integration);


    // --- Project API Endpoints (/v2/domains/{domainIdentifier}/projects) ---
    const projectsResource = domainIdentifierResource.addResource('projects');
    
    // POST /v2/domains/{domainIdentifier}/projects (Create)
    projectsResource.addMethod('POST', integration);
    // GET /v2/domains/{domainIdentifier}/projects (List)
    projectsResource.addMethod('GET', integration);
    
    const projectIdResource = projectsResource.addResource('{identifier}');
    // GET /v2/domains/{domainIdentifier}/projects/{identifier} (Get)
    projectIdResource.addMethod('GET', integration);
    // PATCH /v2/domains/{domainIdentifier}/projects/{identifier} (Update)
    projectIdResource.addMethod('PATCH', integration);
    // DELETE /v2/domains/{domainIdentifier}/projects/{identifier} (Delete)
    projectIdResource.addMethod('DELETE', integration);

    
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
