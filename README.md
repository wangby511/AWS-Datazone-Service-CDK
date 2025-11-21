# AWS Datazone Service - TypeScript CDK Infrastructure

该目录包含使用 AWS CDK (TypeScript) 定义的云基础设施代码。它负责配置 API Gateway、Lambda 函数、DynamoDB 表以及它们之间的权限和环境变量。

## Setup & Deploy

1.  **Prerequisites**: Ensure the Java backend is built.
    ```bash
    cd ../AWS-Datazone-Service
    mvn clean install
    ```

2.  **Install Dependencies**:
    ```bash
    npm install
    ```

3.  **Deploy to 'personal' stage (default)**:
    ```bash
    cdk deploy
    ```

4.  **Deploy to specific stage (e.g., dev, prod)**:
    ```bash
    cdk deploy -c stage=dev
    ```
