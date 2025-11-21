#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { InfrastructureStack } from '../lib/infrastructure-stack';

const app = new cdk.App();

// 1. 获取 Stage (CLI Context -> 默认值)
const stage = app.node.tryGetContext('stage') || 'personal';

// 2. 动态生成 Stack 名称
const stackName = `AwsDatazoneStack-${stage}`;

console.log(`Deploying stack: ${stackName} (Stage: ${stage})`);

// 3. 实例化 Stack
new InfrastructureStack(app, stackName, {
  stage: stage,
  env: { 
    account: process.env.CDK_DEFAULT_ACCOUNT, 
    region: process.env.CDK_DEFAULT_REGION 
  }
});

app.synth();
