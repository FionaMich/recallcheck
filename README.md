# RecallCheck

Medicine recall alerts for patients, caregivers and small pharmacies. Save the medicines you or a family member take; when one is recalled in the US, Canada, Australia or Ireland, RecallCheck sends a plain-language alert that links to the official notice, tells you to speak to your pharmacist, and carries a signature anyone can verify in a browser.

All data in this project is synthetic. RecallCheck does not give medical advice.

## At a glance

Status: in development (December 2026), built for the AWS Builder Center hackathon "Amplify Your Ideas".

| Part | Built with |
| --- | --- |
| Web app | Vue 3, TypeScript, Vite, on AWS Amplify Hosting |
| Backend | AWS Amplify Gen 2: Cognito, AppSync and DynamoDB, S3, Lambda |
| Agent pipeline | Amazon EventBridge, AWS Lambda, Amazon Bedrock (Amazon Nova, a Claude model as checker), LangChain, LangGraph, LangSmith |
| Signed alerts | AWS KMS (ECDSA P-256), verified in the browser with WebCrypto |
| MCP server | Amazon Bedrock AgentCore Gateway |

## Architecture

To be written as the build lands.

## Running it

```bash
npm install
npx ampx sandbox     # deploys a personal cloud sandbox and writes amplify_outputs.json
npm run dev
```

## Testing

```bash
npm run test:unit
npm run test:e2e
```

## Licence

MIT. See [LICENSE](LICENSE).
