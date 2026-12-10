#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { InfrastructureStack } from '../lib/infrastructure-stack';

const app = new cdk.App();

const stage = app.node.tryGetContext('stage') || 'personal';
const authMode = app.node.tryGetContext('authMode');

const stackName = `AwsDatazoneStack-${stage}`;

console.log(`Deploying stack: ${stackName} (Stage: ${stage}, AuthMode: ${authMode || (stage === 'prod' ? 'SIGV4_STRICT' : 'HYBRID')})`);

new InfrastructureStack(app, stackName, {
  stage: stage,
  authMode: authMode,
  env: { 
    account: process.env.CDK_DEFAULT_ACCOUNT, 
    region: process.env.CDK_DEFAULT_REGION 
  }
});

app.synth();
