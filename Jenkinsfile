// ============================================================
//  DeployVerse -- Jenkinsfile
//  Windows & Unix compatible Declarative Pipeline for CI/CD
//  - One-click dual deployment (Frontend + Backend) or single-service
//  - No readJSON / pipeline-utility-steps dependency
//  - No hardcoded Docker Desktop executable paths
// ============================================================

def runCmd(String cmd) {
    if (isUnix()) {
        sh cmd
    } else {
        bat cmd
    }
}

// Parse package.json without readJSON (no extra Jenkins plugins required)
def readPackageMeta(String pkgPath) {
    def meta = [hasBuild: false, hasStart: false, isFrontend: false, outputDir: 'dist', main: 'index.js', port: '5000', isJsonServer: false]
    if (!fileExists(pkgPath)) {
        return meta
    }
    def raw = ''
    withEnv(["DV_PKG_PATH=${pkgPath}"]) {
        def js = "const p=JSON.parse(require('fs').readFileSync(process.env.DV_PKG_PATH,'utf8'));" +
                 "const d=Object.assign({},p.dependencies||{},p.devDependencies||{});" +
                 "const sc=(p&&p.scripts&&p.scripts.start)?String(p.scripts.start):'';" +
                 "const b=(p&&p.scripts&&p.scripts.build)?'1':'0';" +
                 "const s=sc?'1':'0';" +
                 "const fe=(d.react||d.vite||d['react-dom']||d['@vitejs/plugin-react']||d['react-scripts']||b==='1')?'1':'0';" +
                 "const o=(p&&p.config&&p.config.outputDir)?p.config.outputDir:(d['react-scripts']&&!d.vite?'build':'dist');" +
                 "const m=(p&&p.main)?p.main:'index.js';" +
                 "const pm=sc.match(/(?:--port|-p)\\s+(\\d+)/);" +
                 "const pt=pm?pm[1]:'5000';" +
                 "const jsn=(sc.includes('json-server')&&!sc.includes('--host'))?'1':'0';" +
                 "process.stdout.write([b,s,fe,o,m,pt,jsn].join('|'));"
        if (isUnix()) {
            raw = sh(script: "node -e \"${js}\"", returnStdout: true).trim()
        } else {
            raw = bat(script: "@node -e \"${js}\"", returnStdout: true).trim()
        }
    }
    def parts = raw.tokenize('|')
    if (parts.size() >= 1) { meta.hasBuild     = (parts[0] == '1') }
    if (parts.size() >= 2) { meta.hasStart     = (parts[1] == '1') }
    if (parts.size() >= 3) { meta.isFrontend   = (parts[2] == '1') }
    if (parts.size() >= 4) { meta.outputDir    = parts[3] }
    if (parts.size() >= 5) { meta.main         = parts[4] }
    if (parts.size() >= 6) { meta.port         = parts[5] }
    if (parts.size() >= 7) { meta.isJsonServer = (parts[6] == '1') }
    return meta
}

@NonCPS
def parseExposedPortFromText(String content, String fallbackPort) {
    def m = (content =~ /(?m)^\s*EXPOSE\s+(\d+)/)
    return m ? m[0][1].toString() : fallbackPort
}

@NonCPS
def extractFinalPortFromOutput(String output) {
    def m = ((output ?: '') =~ /DV_FINAL_PORT=(\d+)/)
    return m ? m[0][1].toString() : ''
}

def extractExposedPort(String dockerfilePath, String fallbackPort) {
    if (!fileExists(dockerfilePath)) {
        return fallbackPort
    }
    def content = readFile(dockerfilePath)
    return parseExposedPortFromText(content, fallbackPort)
}

def validateSafeInputs(Map cfg) {
    if (cfg.accountId != null && !(cfg.accountId ==~ /^\d{12}$/)) {
        error("Invalid AWS_ACCOUNT_ID '${cfg.accountId}': must be a 12-digit number.")
    }
    if (cfg.region != null && !(cfg.region ==~ /^[a-z]{2}-[a-z-]+-\d+$/)) {
        error("Invalid AWS_REGION '${cfg.region}': expected format like ap-south-1 or us-east-1.")
    }
    if (cfg.ecrRepo != null && (!(cfg.ecrRepo ==~ /^[a-z0-9]+(?:[._\/-][a-z0-9]+)*$/) || cfg.ecrRepo.length() > 256)) {
        error("Invalid ECR repository '${cfg.ecrRepo}': must match AWS ECR repository naming rules.")
    }
    if (cfg.ec2Host != null && !(cfg.ec2Host ==~ /^[A-Za-z0-9.-]+$/)) {
        error("Invalid EC2_HOST '${cfg.ec2Host}': only hostname/IP characters [A-Za-z0-9.-] are allowed.")
    }
    if (cfg.deployPort != null && cfg.deployPort != 'auto') {
        if (!(cfg.deployPort ==~ /^\d+$/)) {
            error("Invalid deploy port '${cfg.deployPort}': must be 'auto' or a valid port number.")
        }
        def p = cfg.deployPort.toInteger()
        if ((p < 1024 && p != 80 && p != 443) || p > 65535) {
            error("Invalid deploy port '${cfg.deployPort}': must be 80, 443, or 1024-65535.")
        }
    }
    if (cfg.containerPort != null && cfg.containerPort != 'auto') {
        if (!(cfg.containerPort ==~ /^\d+$/)) {
            error("Invalid CONTAINER_PORT '${cfg.containerPort}': must be 'auto' or 1-65535.")
        }
        def cp = cfg.containerPort.toInteger()
        if (cp < 1 || cp > 65535) {
            error("Invalid CONTAINER_PORT '${cfg.containerPort}': must be between 1 and 65535.")
        }
    }
}

def buildServiceDockerImage(Map svc) {
    def buildCtx       = svc.buildCtx
    def role           = svc.role // 'frontend' | 'backend' | 'dockerfile'
    def imageRepo      = svc.imageRepo
    def dockerfilePath = "${buildCtx}/Dockerfile"
    def imageTagged    = "${imageRepo}:${env.BUILD_NUMBER}"
    def imageLatest    = "${imageRepo}:latest"
    def defaultPort    = (role == 'backend') ? '5000' : '80'
    def containerPort  = defaultPort

    if (fileExists(dockerfilePath)) {
        containerPort = extractExposedPort(dockerfilePath, defaultPort)
        echo "[${role}] Using existing Dockerfile: ${dockerfilePath} (container port: ${containerPort})"
    } else if (role == 'frontend') {
        echo "[${role}] Dockerfile not found at ${dockerfilePath}. Generating React/Vite multi-stage Node.js + Nginx Dockerfile."
        def outDir = svc.outputDir ?: 'dist'
        def nginxSpaConf = """server {
    listen 80;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;
    location / {
        try_files \$uri \$uri/ /index.html;
    }
    location /healthz {
        access_log off;
        return 200 "ok\\n";
        add_header Content-Type text/plain;
    }
}
"""
        writeFile(file: "${buildCtx}/nginx.ci.conf", text: nginxSpaConf)
        def generatedDockerfile
        if (fileExists("${buildCtx}/package.json")) {
            generatedDockerfile = """\
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY . .
RUN npm run build

FROM nginx:alpine
RUN rm -f /etc/nginx/conf.d/default.conf
COPY --from=build /app/${outDir} /usr/share/nginx/html
COPY nginx.ci.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
"""
        } else {
            generatedDockerfile = """\
FROM nginx:alpine
RUN rm -f /etc/nginx/conf.d/default.conf
COPY . /usr/share/nginx/html
COPY nginx.ci.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
"""
        }
        dockerfilePath = "${buildCtx}/Dockerfile.ci"
        writeFile(file: dockerfilePath, text: generatedDockerfile)
        containerPort = '80'
    } else {
        echo "[${role}] Dockerfile not found at ${dockerfilePath}. Generating Node.js backend Dockerfile."
        def pkgMeta = readPackageMeta("${buildCtx}/package.json")
        def backendPort = pkgMeta.port ?: '5000'
        def cmdLine
        if (pkgMeta.isJsonServer) {
            cmdLine = '["npm", "start", "--", "--host", "0.0.0.0"]'
        } else if (pkgMeta.hasStart) {
            cmdLine = '["npm", "start"]'
        } else {
            cmdLine = "[\"node\", \"${pkgMeta.main}\"]"
        }
        def generatedDockerfile = """\
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi
COPY . .
ENV NODE_ENV=production
ENV PORT=${backendPort}
EXPOSE ${backendPort}
CMD ${cmdLine}
"""
        dockerfilePath = "${buildCtx}/Dockerfile.ci"
        writeFile(file: dockerfilePath, text: generatedDockerfile)
        containerPort = backendPort
    }

    echo "[${role}] Dockerfile     : ${dockerfilePath}"
    echo "[${role}] Build context  : ${buildCtx}"
    echo "[${role}] Container port : ${containerPort}"
    echo "[${role}] Image tags     : ${imageTagged}, ${imageLatest}"

    runCmd("docker build -f \"${dockerfilePath}\" -t \"${imageTagged}\" -t \"${imageLatest}\" \"${buildCtx}\"")
    return [imageTagged: imageTagged, imageLatest: imageLatest, containerPort: containerPort]
}

def pushServiceToEcr(String localImage, String ecrRegistry, String ecrRepo) {
    def ecrTagged = "${ecrRegistry}/${ecrRepo}:${env.BUILD_NUMBER}"
    def ecrLatest = "${ecrRegistry}/${ecrRepo}:latest"
    runCmd("docker tag \"${localImage}\" \"${ecrTagged}\"")
    runCmd("docker tag \"${localImage}\" \"${ecrLatest}\"")
    retry(3) {
        runCmd("docker push \"${ecrTagged}\"")
    }
    retry(3) {
        runCmd("docker push \"${ecrLatest}\"")
    }
    echo "Pushed image to ECR: ${ecrTagged}"
    return ecrTagged
}

def deployServiceToEc2(Map cfg) {
    def role          = cfg.role
    def region        = cfg.region
    def ec2Host       = cfg.ec2Host
    def reqPort       = cfg.deployPort
    def containerPort = cfg.containerPort
    def ecrRegistry   = cfg.ecrRegistry
    def ecrImage      = cfg.ecrImage
    def containerName = cfg.containerName
    def networkAlias  = cfg.networkAlias ?: ''
    def buildNum      = env.BUILD_NUMBER.toString()

    if (!(buildNum ==~ /^\d+$/)) { error("Invalid BUILD_NUMBER '${buildNum}'") }
    if (!(containerName ==~ /^[a-z0-9][a-z0-9._-]*$/)) { error("Invalid container name '${containerName}'") }

    def candSuffix    = "-cand-${buildNum}"
    def candMaxPrefix = Math.max(1, 63 - candSuffix.length())
    def candidateName = "${containerName.take(candMaxPrefix).replaceAll(/-+$/, '')}${candSuffix}"

    def rbSuffix      = "-rb-${buildNum}"
    def rbMaxPrefix   = Math.max(1, 63 - rbSuffix.length())
    def backupName    = "${containerName.take(rbMaxPrefix).replaceAll(/-+$/, '')}${rbSuffix}"

    def aliasFlag = networkAlias ? "--network-alias '${networkAlias}'" : ''

    def remoteScript = """#!/usr/bin/env bash
set -euo pipefail

ECR_REGISTRY='${ecrRegistry}'
ECR_IMAGE='${ecrImage}'
AWS_REGION='${region}'
CONTAINER_NAME='${containerName}'
CANDIDATE_NAME='${candidateName}'
BACKUP_NAME='${backupName}'
REQ_PORT='${reqPort}'
CONTAINER_PORT='${containerPort}'
DOCKER_NET='deployverse-net'
SWAP_ACTIVE=0

rollback_on_error() {
    local exit_code=\$?
    docker rm -f "\$CANDIDATE_NAME" >/dev/null 2>&1 || true
    if [ "\$SWAP_ACTIVE" -eq 1 ]; then
        echo "[${role}] Deployment swap failed; rolling back to previous container..." >&2
        docker rm -f "\$CONTAINER_NAME" >/dev/null 2>&1 || true
        if docker container inspect "\$BACKUP_NAME" >/dev/null 2>&1; then
            docker rename "\$BACKUP_NAME" "\$CONTAINER_NAME"
            docker start "\$CONTAINER_NAME" >/dev/null
            echo "[${role}] Rollback complete: restored previous container \$CONTAINER_NAME." >&2
        fi
    fi
    exit "\$exit_code"
}
trap rollback_on_error ERR

# 1. Ensure shared Docker network exists (allows Nginx -> deployverse-backend DNS)
docker network inspect "\$DOCKER_NET" >/dev/null 2>&1 || docker network create "\$DOCKER_NET"

# 2. Authenticate to ECR using EC2 IAM role (DeployVerse-EC2-ECR-Role) if aws CLI is present
if command -v aws >/dev/null 2>&1; then
    aws ecr get-login-password --region "\$AWS_REGION" | docker login --username AWS --password-stdin "\$ECR_REGISTRY"
fi

# 3. Resolve target host port & validate against collisions
is_port_free() {
    local p="\$1"
    ! ss -tuln | awk '{print \$5}' | grep -qE "[:.]\${p}\$"
}

if [ "\$REQ_PORT" = "auto" ] || [ -z "\$REQ_PORT" ]; then
    FINAL_PORT=\$(docker port "\$CONTAINER_NAME" "\${CONTAINER_PORT}/tcp" 2>/dev/null | head -n1 | awk -F: '{print \$NF}' || true)
    if [ -z "\$FINAL_PORT" ]; then
        FINAL_PORT=\$(docker inspect -f '{{range \$p, \$conf := .NetworkSettings.Ports}}{{if \$conf}}{{(index \$conf 0).HostPort}} {{end}}{{end}}' "\$CONTAINER_NAME" 2>/dev/null | awk '{print \$1}' || true)
    fi
    if [ -z "\$FINAL_PORT" ]; then
        for p in \$(seq 8080 8199); do
            if is_port_free "\$p"; then
                FINAL_PORT="\$p"
                break
            fi
        done
    fi
else
    if ! echo "\$REQ_PORT" | grep -qE '^[0-9]+\$' || { [ "\$REQ_PORT" -lt 1024 ] && [ "\$REQ_PORT" -ne 80 ] && [ "\$REQ_PORT" -ne 443 ]; } || [ "\$REQ_PORT" -gt 65535 ]; then
        echo "ERROR: Invalid deploy port '\$REQ_PORT'" >&2
        exit 1
    fi
    OWNER=\$(docker ps --filter "publish=\$REQ_PORT" --format '{{.Names}}' | head -n1 || true)
    if [ -n "\$OWNER" ] && [ "\$OWNER" != "\$CONTAINER_NAME" ]; then
        echo "ERROR: Port \$REQ_PORT is already used by another container: \$OWNER" >&2
        exit 1
    fi
    if [ -z "\$OWNER" ] && ! is_port_free "\$REQ_PORT"; then
        echo "ERROR: Port \$REQ_PORT is already in use on EC2 host." >&2
        exit 1
    fi
    FINAL_PORT="\$REQ_PORT"
fi

if [ -z "\${FINAL_PORT:-}" ]; then
    echo "ERROR: No free deployment port available." >&2
    exit 1
fi

# 4. Pull new image (existing containers remain untouched if pull fails)
docker pull "\$ECR_IMAGE"

# 5. Start & health-check candidate container on an ephemeral staging port first
STAGING_PORT=""
for p in \$(seq 18081 18199); do
    if is_port_free "\$p"; then
        STAGING_PORT="\$p"
        break
    fi
done

if [ -z "\$STAGING_PORT" ]; then
    echo "ERROR: No free staging port available." >&2
    exit 1
fi

docker rm -f "\$CANDIDATE_NAME" >/dev/null 2>&1 || true
docker run -d --name "\$CANDIDATE_NAME" --network "\$DOCKER_NET" -p "127.0.0.1:\${STAGING_PORT}:\${CONTAINER_PORT}" "\$ECR_IMAGE"

for i in \$(seq 1 10); do
    if curl -fsS "http://127.0.0.1:\${STAGING_PORT}/healthz" >/dev/null 2>&1 || curl -fsS "http://127.0.0.1:\${STAGING_PORT}/api/health" >/dev/null 2>&1 || curl -fsS -o /dev/null "http://127.0.0.1:\${STAGING_PORT}/" 2>/dev/null; then
        break
    fi
    if [ "\$i" -eq 10 ]; then
        echo "ERROR: [${role}] Candidate container failed health check; keeping existing deployment untouched." >&2
        docker logs "\$CANDIDATE_NAME" >&2 || true
        exit 1
    fi
    sleep 2
done
docker rm -f "\$CANDIDATE_NAME" >/dev/null 2>&1 || true

# 6. Candidate passed: preserve previous container for rollback before swapping
docker rm -f "\$BACKUP_NAME" >/dev/null 2>&1 || true
if docker container inspect "\$CONTAINER_NAME" >/dev/null 2>&1; then
    docker rename "\$CONTAINER_NAME" "\$BACKUP_NAME"
    docker stop "\$BACKUP_NAME" >/dev/null 2>&1 || true
fi
SWAP_ACTIVE=1

docker run -d --name "\$CONTAINER_NAME" --network "\$DOCKER_NET" ${aliasFlag} --restart unless-stopped -p "\${FINAL_PORT}:\${CONTAINER_PORT}" "\$ECR_IMAGE"
for i in \$(seq 1 10); do
    if [ "\$(docker inspect -f '{{.State.Running}}' "\$CONTAINER_NAME" 2>/dev/null || echo false)" = "true" ] && { curl -fsS "http://127.0.0.1:\${FINAL_PORT}/healthz" >/dev/null 2>&1 || curl -fsS "http://127.0.0.1:\${FINAL_PORT}/api/health" >/dev/null 2>&1 || curl -fsS -o /dev/null "http://127.0.0.1:\${FINAL_PORT}/" 2>/dev/null; }; then
        break
    fi
    if [ "\$i" -eq 10 ]; then
        echo "ERROR: [${role}] Final container failed health check on port \${FINAL_PORT}." >&2
        docker logs "\$CONTAINER_NAME" >&2 || true
        exit 1
    fi
    sleep 2
done

SWAP_ACTIVE=0
docker rm -f "\$BACKUP_NAME" >/dev/null 2>&1 || true
docker ps --filter "name=^\${CONTAINER_NAME}\$" --filter "status=running" --format "table {{.Names}}\\t{{.Status}}\\t{{.Ports}}"
echo "DV_FINAL_PORT=\$FINAL_PORT"
"""

    def deployOut = ''
    def finalPort = ''
    writeFile(file: '.dv-deploy.sh', text: remoteScript)
    try {
        withCredentials([
            usernamePassword(
                credentialsId: 'aws-credentials',
                usernameVariable: 'AWS_ACCESS_KEY_ID',
                passwordVariable: 'AWS_SECRET_ACCESS_KEY'
            ),
            sshUserPrivateKey(
                credentialsId: 'ec2-ssh-key',
                keyFileVariable: 'EC2_SSH_KEY',
                usernameVariable: 'EC2_SSH_USER'
            )
        ]) {
            withEnv([
                "AWS_DEFAULT_REGION=${region}",
                "EC2_HOST=${ec2Host}",
                "ECR_REGISTRY=${ecrRegistry}"
            ]) {
                if (isUnix()) {
                    sh 'ssh -i "$EC2_SSH_KEY" -o StrictHostKeyChecking=accept-new -o BatchMode=yes "$EC2_SSH_USER@$EC2_HOST" "command -v aws >/dev/null 2>&1" || aws ecr get-login-password --region "$AWS_DEFAULT_REGION" | ssh -i "$EC2_SSH_KEY" -o StrictHostKeyChecking=accept-new -o BatchMode=yes "$EC2_SSH_USER@$EC2_HOST" "docker login --username AWS --password-stdin $ECR_REGISTRY"'
                    deployOut = sh(script: 'ssh -i "$EC2_SSH_KEY" -o StrictHostKeyChecking=accept-new -o BatchMode=yes "$EC2_SSH_USER@$EC2_HOST" "bash -s" < .dv-deploy.sh', returnStdout: true)
                } else {
                    bat '''@echo off
copy /y "%EC2_SSH_KEY%" .dv-ssh-key >nul
for /f "delims=" %%U in ('whoami') do icacls .dv-ssh-key /inheritance:r /grant:r "%%U:F" >nul
ssh -i .dv-ssh-key -o StrictHostKeyChecking=accept-new -o BatchMode=yes "%EC2_SSH_USER%@%EC2_HOST%" "command -v aws >/dev/null 2>&1" || aws ecr get-login-password --region "%AWS_DEFAULT_REGION%" | ssh -i .dv-ssh-key -o StrictHostKeyChecking=accept-new -o BatchMode=yes "%EC2_SSH_USER%@%EC2_HOST%" "docker login --username AWS --password-stdin %ECR_REGISTRY%"
'''
                    deployOut = bat(script: '@ssh -i .dv-ssh-key -o StrictHostKeyChecking=accept-new -o BatchMode=yes "%EC2_SSH_USER%@%EC2_HOST%" "bash -s" < .dv-deploy.sh', returnStdout: true)
                }
                echo deployOut

                finalPort = extractFinalPortFromOutput(deployOut)
                if (!finalPort) {
                    error("[${role}] Deployment failed: DV_FINAL_PORT could not be extracted from EC2 deployment output.")
                }
                def finalPortNum = finalPort.toInteger()
                if (finalPortNum < 1 || finalPortNum > 65535) {
                    error("[${role}] Deployment failed: Extracted DV_FINAL_PORT '${finalPort}' is outside valid port range 1-65535.")
                }
                def deployUrl = "http://${ec2Host}:${finalPort}"

                // Validate EC2 Security Group / external reachability from Jenkins
                runCmd(isUnix()
                    ? "curl -fsS --max-time 10 \"${deployUrl}/\" >/dev/null || (echo 'ERROR: [${role}] EC2 local health passed, but ${deployUrl} is unreachable from Jenkins. Check EC2 Security Group inbound TCP ${finalPort}.' >&2; exit 1)"
                    : """@echo off
curl.exe -fsS --max-time 10 "${deployUrl}/" >nul || (echo ERROR: [${role}] EC2 local health passed, but ${deployUrl} is unreachable from Jenkins. Check EC2 Security Group inbound TCP ${finalPort}. & exit /b 1)
""")
                return deployUrl
            }
        }
    } finally {
        runCmd(isUnix() ? 'rm -f .dv-deploy.sh' : '@if exist .dv-deploy.sh del /f /q .dv-deploy.sh & @if exist .dv-ssh-key del /f /q .dv-ssh-key')
    }
}

pipeline {
    agent any

    parameters {
        string(
            name: 'REPO_URL',
            defaultValue: 'https://github.com/Sagarreddy05/Deployverse.git',
            description: 'GitHub repository HTTPS URL'
        )
        string(
            name: 'BRANCH',
            defaultValue: 'main',
            description: 'Git branch to build'
        )
        string(
            name: 'TARGET_DIR',
            defaultValue: '.',
            description: 'Subdirectory within repository (use "." for root)'
        )
        choice(
            name: 'DEPLOY_TARGET',
            choices: ['both', 'frontend', 'backend'],
            description: 'Select services to build and deploy (both, frontend only, or backend only)'
        )
        string(
            name: 'AWS_ACCOUNT_ID',
            defaultValue: '835275507880',
            description: '12-digit AWS Account ID for ECR (leave blank to skip AWS ECR push/deploy)'
        )
        string(
            name: 'AWS_REGION',
            defaultValue: 'ap-south-1',
            description: 'AWS Region for ECR'
        )
        string(
            name: 'FRONTEND_ECR_REPOSITORY',
            defaultValue: 'deployverse-frontend',
            description: 'AWS ECR repository name for frontend'
        )
        string(
            name: 'BACKEND_ECR_REPOSITORY',
            defaultValue: 'deployverse-backend',
            description: 'AWS ECR repository name for backend'
        )
        string(
            name: 'EC2_HOST',
            defaultValue: '',
            description: 'Target Ubuntu EC2 public IP or DNS name'
        )
        string(
            name: 'FRONTEND_DEPLOY_PORT',
            defaultValue: '8080',
            description: 'EC2 host port for frontend (e.g. 8080) or "auto"'
        )
        string(
            name: 'BACKEND_DEPLOY_PORT',
            defaultValue: '8081',
            description: 'EC2 host port for backend (e.g. 8081) or "auto"'
        )
        string(
            name: 'CONTAINER_PORT',
            defaultValue: 'auto',
            description: 'Override container exposed port (e.g. 80, 3000, 5000) or "auto" to detect per service'
        )
    }

    environment {
        NODE_ENV = 'ci'
    }

    options {
        timeout(time: 30, unit: 'MINUTES')
        timestamps()
        skipDefaultCheckout(true)
    }

    stages {

        // STAGE 1: CHECKOUT
        stage('Checkout') {
            steps {
                echo '========== STAGE 1: CHECKOUT =========='
                echo "Repository    : ${params.REPO_URL}"
                echo "Branch        : ${params.BRANCH}"
                echo "Deploy Target : ${params.DEPLOY_TARGET}"

                deleteDir()

                checkout scmGit(
                    branches: [[name: "*/${params.BRANCH}"]],
                    userRemoteConfigs: [[
                        url: "${params.REPO_URL}"
                    ]]
                )

                script {
                    runCmd(isUnix() ? 'ls -la' : 'dir')
                }
            }
        }

        // STAGE 2: VALIDATE PROJECT
        stage('Validate Project') {
            steps {
                echo '========== STAGE 2: VALIDATE PROJECT =========='
                script {
                    def targetDir = (params.TARGET_DIR ?: '.').trim()
                    if (!targetDir || targetDir == '/') {
                        targetDir = '.'
                    }
                    env.DV_TARGET_DIR = targetDir

                    def deployTarget      = (params.DEPLOY_TARGET ?: 'both').trim()
                    def frontendSubdir    = ''
                    def backendSubdir     = ''
                    def hasFrontend       = false
                    def hasBackend        = false
                    def hasRootPackage    = false
                    def hasRootDockerfile = false
                    def rootMeta          = [hasBuild: false, hasStart: false, isFrontend: false, outputDir: 'dist', main: 'index.js']

                    dir(targetDir) {
                        frontendSubdir    = (fileExists('Frontend/package.json') || fileExists('Frontend/Dockerfile') || fileExists('Frontend/index.html')) ? 'Frontend'
                                          : ((fileExists('frontend/package.json') || fileExists('frontend/Dockerfile') || fileExists('frontend/index.html')) ? 'frontend' : '')
                        backendSubdir     = (fileExists('Backend/package.json') || fileExists('Backend/Dockerfile')) ? 'Backend'
                                          : ((fileExists('backend/package.json') || fileExists('backend/Dockerfile')) ? 'backend' : '')
                        hasFrontend       = (frontendSubdir != '')
                        hasBackend        = (backendSubdir != '')
                        hasRootPackage    = fileExists('package.json')
                        hasRootDockerfile = fileExists('Dockerfile')
                        if (hasRootPackage) {
                            rootMeta = readPackageMeta('package.json')
                        }
                    }

                    if (!hasFrontend && !hasBackend && !hasRootPackage && !hasRootDockerfile) {
                        error("No supported Node.js project or Dockerfile found in ${targetDir}.")
                    }

                    def repoSlug = params.REPO_URL
                        .tokenize('/')
                        .last()
                        .replaceAll(/\.git$/, '')
                        .toLowerCase()
                        .replaceAll(/[^a-z0-9]+/, '-')
                        .replaceAll(/^-+|-+$/, '')

                    // Determine which services to build/deploy
                    def deployFrontend = false
                    def deployBackend  = false

                    if (hasFrontend || hasBackend) {
                        if (deployTarget == 'both') {
                            deployFrontend = hasFrontend
                            deployBackend  = hasBackend
                        } else if (deployTarget == 'frontend') {
                            if (!hasFrontend) { error("DEPLOY_TARGET=frontend selected, but no Frontend/frontend folder was found in ${targetDir}.") }
                            deployFrontend = true
                        } else if (deployTarget == 'backend') {
                            if (!hasBackend) { error("DEPLOY_TARGET=backend selected, but no Backend/backend folder was found in ${targetDir}.") }
                            deployBackend = true
                        }
                    } else if (hasRootPackage) {
                        if (rootMeta.isFrontend) {
                            if (deployTarget == 'backend') { error("DEPLOY_TARGET=backend selected, but root project is a React/Vite frontend.") }
                            deployFrontend = true
                        } else {
                            if (deployTarget == 'frontend') { error("DEPLOY_TARGET=frontend selected, but root project is a Node.js backend.") }
                            deployBackend = true
                        }
                    } else {
                        deployFrontend = true
                    }

                    env.DV_FRONTEND_DIR        = frontendSubdir
                    env.DV_BACKEND_DIR         = backendSubdir
                    env.DV_HAS_FRONTEND        = hasFrontend.toString()
                    env.DV_HAS_BACKEND         = hasBackend.toString()
                    env.DV_HAS_ROOT_PACKAGE    = hasRootPackage.toString()
                    env.DV_HAS_ROOT_DOCKERFILE = hasRootDockerfile.toString()
                    env.DV_DEPLOY_FRONTEND     = deployFrontend.toString()
                    env.DV_DEPLOY_BACKEND      = deployBackend.toString()

                    def feImageRepo = (repoSlug == 'deployverse') ? 'deployverse-frontend' : "${repoSlug}-frontend"
                    def beImageRepo = (repoSlug == 'deployverse') ? 'deployverse-backend'  : "${repoSlug}-backend"
                    if (!hasFrontend && !hasBackend) {
                        feImageRepo = repoSlug
                        beImageRepo = repoSlug
                    }

                    env.DV_FE_IMAGE_NAME = feImageRepo
                    env.DV_BE_IMAGE_NAME = beImageRepo
                    env.DV_PROJECT_TYPE  = (deployFrontend && deployBackend) ? 'nodejs-fullstack'
                                         : (deployFrontend ? 'nodejs-frontend' : 'nodejs-backend')

                    echo "Target directory  : ${targetDir}"
                    echo "Deploy target     : ${deployTarget} (frontend=${deployFrontend}, backend=${deployBackend})"
                    echo "Frontend folder   : ${frontendSubdir ?: (deployFrontend ? targetDir : 'n/a')}"
                    echo "Backend folder    : ${backendSubdir ?: (deployBackend ? targetDir : 'n/a')}"
                    echo "Frontend image    : ${feImageRepo}"
                    echo "Backend image     : ${beImageRepo}"
                }
            }
        }

        // STAGE 3: INSTALL DEPENDENCIES
        stage('Install Dependencies') {
            steps {
                echo '========== STAGE 3: INSTALL DEPENDENCIES =========='
                script {
                    def targetDir = env.DV_TARGET_DIR ?: '.'

                    if (env.DV_DEPLOY_BACKEND == 'true') {
                        def beDir = (env.DV_HAS_BACKEND == 'true' && env.DV_BACKEND_DIR)
                            ? (targetDir == '.' ? env.DV_BACKEND_DIR : "${targetDir}/${env.DV_BACKEND_DIR}")
                            : targetDir
                        dir(beDir) {
                            runCmd(fileExists('package-lock.json') ? 'npm ci' : 'npm install')
                        }
                        echo "Backend dependencies installed (${beDir})."
                    }

                    if (env.DV_DEPLOY_FRONTEND == 'true') {
                        def feDir = (env.DV_HAS_FRONTEND == 'true' && env.DV_FRONTEND_DIR)
                            ? (targetDir == '.' ? env.DV_FRONTEND_DIR : "${targetDir}/${env.DV_FRONTEND_DIR}")
                            : targetDir
                        if (fileExists("${feDir}/package.json")) {
                            dir(feDir) {
                                runCmd(fileExists('package-lock.json') ? 'npm ci' : 'npm install')
                            }
                            echo "Frontend dependencies installed (${feDir})."
                        }
                    }
                }
            }
        }

        // STAGE 4: BUILD
        stage('Build') {
            steps {
                echo '========== STAGE 4: BUILD =========='
                script {
                    def targetDir = env.DV_TARGET_DIR ?: '.'

                    if (env.DV_DEPLOY_FRONTEND == 'true') {
                        def feDir = (env.DV_HAS_FRONTEND == 'true' && env.DV_FRONTEND_DIR)
                            ? (targetDir == '.' ? env.DV_FRONTEND_DIR : "${targetDir}/${env.DV_FRONTEND_DIR}")
                            : targetDir
                        if (fileExists("${feDir}/package.json")) {
                            dir(feDir) {
                                def meta = readPackageMeta('package.json')
                                env.DV_FE_OUTPUT_DIR = meta.outputDir
                                if (meta.hasBuild) {
                                    runCmd('npm run build')
                                    echo "Frontend build completed successfully (${feDir})."
                                } else {
                                    echo "No build script in ${feDir}/package.json -- skipping."
                                }
                            }
                        }
                    } else {
                        echo 'Frontend build skipped (not selected).'
                    }
                }
            }
        }

        // STAGE 5: DOCKER BUILD
        stage('Docker Build') {
            steps {
                echo '========== STAGE 5: DOCKER BUILD =========='
                script {
                    def targetDir = env.DV_TARGET_DIR ?: '.'

                    echo 'Verifying Docker CLI and Docker Desktop engine...'
                    runCmd('docker --version')
                    runCmd('docker info')

                    if (env.DV_DEPLOY_BACKEND == 'true') {
                        def beCtx = (env.DV_HAS_BACKEND == 'true' && env.DV_BACKEND_DIR)
                            ? (targetDir == '.' ? env.DV_BACKEND_DIR : "${targetDir}/${env.DV_BACKEND_DIR}")
                            : targetDir
                        def beRes = buildServiceDockerImage([
                            role: 'backend',
                            buildCtx: beCtx,
                            imageRepo: env.DV_BE_IMAGE_NAME
                        ])
                        env.DV_BE_IMAGE_FULL     = beRes.imageTagged
                        env.DV_BE_IMAGE_LATEST   = beRes.imageLatest
                        env.DV_BE_CONTAINER_PORT = beRes.containerPort
                    }

                    if (env.DV_DEPLOY_FRONTEND == 'true') {
                        def feCtx = (env.DV_HAS_FRONTEND == 'true' && env.DV_FRONTEND_DIR)
                            ? (targetDir == '.' ? env.DV_FRONTEND_DIR : "${targetDir}/${env.DV_FRONTEND_DIR}")
                            : targetDir
                        def feRes = buildServiceDockerImage([
                            role: (env.DV_HAS_FRONTEND == 'true' || env.DV_HAS_ROOT_PACKAGE == 'true') ? 'frontend' : 'dockerfile',
                            buildCtx: feCtx,
                            imageRepo: env.DV_FE_IMAGE_NAME,
                            outputDir: env.DV_FE_OUTPUT_DIR ?: 'dist'
                        ])
                        env.DV_FE_IMAGE_FULL     = feRes.imageTagged
                        env.DV_FE_IMAGE_LATEST   = feRes.imageLatest
                        env.DV_FE_CONTAINER_PORT = feRes.containerPort
                    }
                }
            }
        }

        // STAGE 6: DOCKER VERIFICATION
        stage('Docker Verification') {
            steps {
                echo '========== STAGE 6: DOCKER VERIFICATION =========='
                script {
                    if (env.DV_DEPLOY_BACKEND == 'true') {
                        runCmd("docker images \"${env.DV_BE_IMAGE_NAME}\"")
                        runCmd("docker image inspect \"${env.DV_BE_IMAGE_LATEST}\"")
                    }
                    if (env.DV_DEPLOY_FRONTEND == 'true') {
                        runCmd("docker images \"${env.DV_FE_IMAGE_NAME}\"")
                        runCmd("docker image inspect \"${env.DV_FE_IMAGE_LATEST}\"")
                    }
                    echo 'Docker image verification successful.'
                }
            }
        }

        // STAGE 7: AWS ECR PUSH
        stage('AWS ECR Push') {
            when {
                expression {
                    (params.AWS_ACCOUNT_ID ?: '').trim() != ''
                }
            }
            steps {
                echo '========== STAGE 7: AWS ECR PUSH =========='
                script {
                    def accountId = params.AWS_ACCOUNT_ID.trim()
                    def region    = (params.AWS_REGION ?: 'ap-south-1').trim()
                    def feEcrRepo = (params.FRONTEND_ECR_REPOSITORY ?: 'deployverse-frontend').trim()
                    def beEcrRepo = (params.BACKEND_ECR_REPOSITORY ?: 'deployverse-backend').trim()

                    validateSafeInputs([accountId: accountId, region: region])
                    if (env.DV_DEPLOY_FRONTEND == 'true') { validateSafeInputs([ecrRepo: feEcrRepo]) }
                    if (env.DV_DEPLOY_BACKEND == 'true')  { validateSafeInputs([ecrRepo: beEcrRepo]) }

                    def ecrRegistry = "${accountId}.dkr.ecr.${region}.amazonaws.com"
                    env.DV_ECR_REGISTRY = ecrRegistry

                    withCredentials([
                        usernamePassword(
                            credentialsId: 'aws-credentials',
                            usernameVariable: 'AWS_ACCESS_KEY_ID',
                            passwordVariable: 'AWS_SECRET_ACCESS_KEY'
                        )
                    ]) {
                        withEnv(["AWS_DEFAULT_REGION=${region}"]) {
                            runCmd(isUnix()
                                ? "aws ecr get-login-password --region '${region}' | docker login --username AWS --password-stdin '${ecrRegistry}'"
                                : """@echo off
aws ecr get-login-password --region "${region}" | docker login --username AWS --password-stdin "${ecrRegistry}"
""")
                        }
                    }

                    if (env.DV_DEPLOY_BACKEND == 'true') {
                        env.DV_BE_ECR_IMAGE = pushServiceToEcr(env.DV_BE_IMAGE_FULL, ecrRegistry, beEcrRepo)
                    }
                    if (env.DV_DEPLOY_FRONTEND == 'true') {
                        env.DV_FE_ECR_IMAGE = pushServiceToEcr(env.DV_FE_IMAGE_FULL, ecrRegistry, feEcrRepo)
                    }
                }
            }
        }

        // STAGE 8: DEPLOY TO EC2
        stage('Deploy to EC2') {
            when {
                expression {
                    (params.AWS_ACCOUNT_ID ?: '').trim() != '' && (params.EC2_HOST ?: '').trim() != ''
                }
            }
            steps {
                echo '========== STAGE 8: DEPLOY TO EC2 =========='
                script {
                    def accountId   = params.AWS_ACCOUNT_ID.trim()
                    def region      = (params.AWS_REGION ?: 'ap-south-1').trim()
                    def ec2Host     = params.EC2_HOST.trim()
                    def fePort      = (params.FRONTEND_DEPLOY_PORT ?: '8080').trim()
                    def bePort      = (params.BACKEND_DEPLOY_PORT ?: '8081').trim()
                    def reqContPort = (params.CONTAINER_PORT ?: 'auto').trim()
                    def ecrRegistry = env.DV_ECR_REGISTRY
                    def targetDir   = (env.DV_TARGET_DIR ?: '.').trim()
                    def targetSlug  = targetDir == '.' ? '' : '-' + targetDir.toLowerCase().replaceAll(/[^a-z0-9]+/, '-').replaceAll(/^-+|-+$/, '')

                    validateSafeInputs([
                        accountId: accountId,
                        region: region,
                        ec2Host: ec2Host,
                        containerPort: reqContPort
                    ])

                    if (env.DV_DEPLOY_BACKEND == 'true') {
                        validateSafeInputs([deployPort: bePort])
                        def beContPort = (reqContPort == 'auto' || reqContPort == '') ? (env.DV_BE_CONTAINER_PORT ?: '5000') : reqContPort
                        def beContainer = "dv-${env.DV_BE_IMAGE_NAME}${targetSlug}".take(63).replaceAll(/-+$/, '')
                        env.DV_BE_DEPLOY_URL = deployServiceToEc2([
                            role: 'backend',
                            region: region,
                            ec2Host: ec2Host,
                            deployPort: bePort,
                            containerPort: beContPort,
                            ecrRegistry: ecrRegistry,
                            ecrImage: env.DV_BE_ECR_IMAGE,
                            containerName: beContainer,
                            networkAlias: 'deployverse-backend'
                        ])
                        echo "Backend deployed and verified at: ${env.DV_BE_DEPLOY_URL}"
                    }

                    if (env.DV_DEPLOY_FRONTEND == 'true') {
                        validateSafeInputs([deployPort: fePort])
                        def feContPort = (reqContPort == 'auto' || reqContPort == '') ? (env.DV_FE_CONTAINER_PORT ?: '80') : reqContPort
                        def feContainer = "dv-${env.DV_FE_IMAGE_NAME}${targetSlug}".take(63).replaceAll(/-+$/, '')
                        env.DV_FE_DEPLOY_URL = deployServiceToEc2([
                            role: 'frontend',
                            region: region,
                            ec2Host: ec2Host,
                            deployPort: fePort,
                            containerPort: feContPort,
                            ecrRegistry: ecrRegistry,
                            ecrImage: env.DV_FE_ECR_IMAGE,
                            containerName: feContainer
                        ])
                        echo "Frontend deployed and verified at: ${env.DV_FE_DEPLOY_URL}"
                    }
                }
            }
        }

        // STAGE 9: REPORT
        stage('Report') {
            steps {
                script {
                    def repoShort = params.REPO_URL
                        .replaceAll(/.*github\.com\//, '')
                        .replaceAll(/\.git$/, '')
                    def feUrl   = env.DV_FE_DEPLOY_URL ?: 'not-deployed'
                    def beUrl   = env.DV_BE_DEPLOY_URL ?: 'not-deployed'
                    def feImage = env.DV_FE_ECR_IMAGE ?: env.DV_FE_IMAGE_LATEST ?: 'n/a'
                    def beImage = env.DV_BE_ECR_IMAGE ?: env.DV_BE_IMAGE_LATEST ?: 'n/a'
                    def primaryUrl   = env.DV_FE_DEPLOY_URL ?: env.DV_BE_DEPLOY_URL ?: 'http://localhost:8080'
                    def primaryImage = (env.DV_DEPLOY_FRONTEND == 'true') ? feImage : beImage

                    echo '========== DEPLOYVERSE PIPELINE REPORT =========='
                    echo "Repository      : ${params.REPO_URL}"
                    echo "Branch          : ${params.BRANCH}"
                    echo "Deploy Target   : ${params.DEPLOY_TARGET}"
                    echo "Build Number    : ${env.BUILD_NUMBER}"
                    if (env.DV_DEPLOY_FRONTEND == 'true') {
                        echo "Frontend Image  : ${feImage}"
                        echo "Frontend URL    : ${feUrl}"
                    }
                    if (env.DV_DEPLOY_BACKEND == 'true') {
                        echo "Backend Image   : ${beImage}"
                        echo "Backend URL     : ${beUrl}"
                    }
                    echo "Result          : ${currentBuild.currentResult}"

                    currentBuild.description =
                        "repo=${repoShort} | " +
                        "type=${env.DV_PROJECT_TYPE} | " +
                        "image=${primaryImage} | " +
                        "url=${primaryUrl}"
                }
            }
        }
    }

    post {
        success {
            echo '======================================'
            echo 'DEPLOYVERSE PIPELINE SUCCESSFUL!'
            echo 'Services built, verified, and reported.'
            echo '======================================'
        }
        failure {
            echo '======================================'
            echo 'PIPELINE FAILED!'
            echo 'Check the first ERROR in Console Output.'
            echo '======================================'
        }
        always {
            echo "Build URL: ${env.BUILD_URL}"
        }
    }
}
