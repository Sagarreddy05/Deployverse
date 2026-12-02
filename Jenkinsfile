// ============================================================
//  DeployVerse -- Jenkinsfile
//  Declarative Pipeline for CI/CD
//
//  Supports: Node.js (frontend/backend/monorepo), Python
//            (Flask / Django / FastAPI), Java (Maven / Gradle),
//            and any project that ships its own Dockerfile.
//
//  Pipeline stages:
//    1. Checkout       -- clone the submitted GitHub repository
//    2. Detect         -- identify language and framework
//    3. Install        -- language-specific dependency install
//    4. Build          -- compile / bundle where applicable
//    5. Docker Build   -- build image (or auto-generate Dockerfile)
//    6. Deploy to K8s  -- load into Minikube, apply manifest
//    7. Report         -- summary + set currentBuild.description
//
//  HOW IT WORKS (critical):
//    skipDefaultCheckout true  -> Jenkins does NOT auto-clone the
//    DeployVerse repo before Stage 1.  Stage 1 clones the
//    USER-SUBMITTED repository (params.REPO_URL) instead.
//    disableConcurrentBuilds() is REMOVED -- it caused Jenkins to
//    return HTTP 303 when a build was already running, making the
//    frontend show false-success while old params were still used.
// ============================================================

pipeline {

    agent any

    // -- Build parameters -----------------------------------------
    parameters {
        string(
            name: 'REPO_URL',
            defaultValue: 'https://github.com/Sagarreddy05/Deployverse.git',
            description: 'GitHub repository HTTPS URL to build and deploy'
        )
        string(
            name: 'BRANCH',
            defaultValue: 'main',
            description: 'Git branch to build'
        )
        string(
            name: 'TARGET_DIR',
            defaultValue: '.',
            description: 'Subdirectory within the repo to build (use "." for the root)'
        )
    }

    // -- Environment ----------------------------------------------
    environment {
        DOCKER_BIN = '"C:\\Users\\reddy\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin\\docker.exe"'
        NODE_ENV   = 'ci'
    }

    // -- Options --------------------------------------------------
    options {
        timeout(time: 25, unit: 'MINUTES')
        timestamps()
        skipDefaultCheckout true   // KEY FIX: Jenkins will NOT auto-clone DeployVerse.
                                   // Stage 1 clones the submitted REPO_URL instead.
        // disableConcurrentBuilds() intentionally removed -- caused HTTP 303
        // false-success when a build was already running.
    }

    stages {

        // -- Stage 1: Checkout ------------------------------------
        // Clones the user-submitted GitHub repository.
        // Because skipDefaultCheckout is true the workspace is empty
        // at this point -- no DeployVerse files are present.
        stage('Checkout') {
            steps {
                echo "=========================================="
                echo " STAGE 1: Checkout"
                echo " Repository : ${params.REPO_URL}"
                echo " Branch     : ${params.BRANCH}"
                echo "=========================================="

                checkout scmGit(
                    branches: [[name: "*/${params.BRANCH}"]],
                    userRemoteConfigs: [[
                        url: "${params.REPO_URL}"
                        // For private repos add: credentialsId: 'github-pat'
                    ]]
                )

                echo "Checkout complete. Workspace contents:"
                script {
                    if (isUnix()) { sh 'ls -la' } else { bat 'dir' }
                }
            }
        }

        // -- Stage 2: Detect Project Type -------------------------
        // Probes the workspace to identify the language/framework.
        // Sets DV_PROJECT_TYPE and DV_HAS_* env vars for downstream
        // stages so each stage does not need to re-run file checks.
        stage('Detect Project') {
            steps {
                echo "=========================================="
                echo " STAGE 2: Detect Project Type"
                echo " Repository : ${params.REPO_URL}"
                echo " Target Dir : ${params.TARGET_DIR}"
                echo "=========================================="

                script {
                    // Resolve the target directory (default to '.' = workspace root)
                    def targetDir = (params.TARGET_DIR ?: '.').trim()
                    if (targetDir == '' || targetDir == '/') targetDir = '.'
                    env.DV_TARGET_DIR = targetDir

                    // Run all file probes inside the target directory
                    def hasDockerfile   = false
                    def hasRootPkg      = false
                    def hasBackendPkg   = false
                    def hasFrontendPkg  = false
                    def hasFrontendDf   = false
                    def hasBackendDf    = false
                    def hasPomXml       = false
                    def hasGradleBuild  = false
                    def hasRequirements = false
                    def hasSetupPy      = false
                    def hasPyproject    = false
                    def hasManagePy     = false

                    dir(targetDir) {
                        hasDockerfile   = fileExists('Dockerfile')
                        hasRootPkg      = fileExists('package.json')
                        hasBackendPkg   = fileExists('Backend/package.json')
                        hasFrontendPkg  = fileExists('Frontend/package.json')
                        hasFrontendDf   = fileExists('Frontend/Dockerfile')
                        hasBackendDf    = fileExists('Backend/Dockerfile')
                        hasPomXml       = fileExists('pom.xml')
                        hasGradleBuild  = fileExists('build.gradle')
                        hasRequirements = fileExists('requirements.txt')
                        hasSetupPy      = fileExists('setup.py')
                        hasPyproject    = fileExists('pyproject.toml')
                        hasManagePy     = fileExists('manage.py')
                    }

                    echo "File probes (in ${targetDir}):"
                    echo "  Dockerfile        : ${hasDockerfile}"
                    echo "  package.json      : ${hasRootPkg}"
                    echo "  Backend/pkg.json  : ${hasBackendPkg}"
                    echo "  Frontend/pkg.json : ${hasFrontendPkg}"
                    echo "  pom.xml           : ${hasPomXml}"
                    echo "  build.gradle      : ${hasGradleBuild}"
                    echo "  requirements.txt  : ${hasRequirements}"
                    echo "  manage.py(Django) : ${hasManagePy}"

                    // Persist flags
                    env.DV_HAS_DOCKERFILE    = hasDockerfile.toString()
                    env.DV_HAS_ROOT_PKG      = hasRootPkg.toString()
                    env.DV_HAS_BACKEND_PKG   = hasBackendPkg.toString()
                    env.DV_HAS_FRONTEND_PKG  = hasFrontendPkg.toString()
                    env.DV_HAS_FRONTEND_DF   = hasFrontendDf.toString()
                    env.DV_HAS_BACKEND_DF    = hasBackendDf.toString()
                    env.DV_HAS_POM           = hasPomXml.toString()
                    env.DV_HAS_GRADLE        = hasGradleBuild.toString()
                    env.DV_HAS_REQUIREMENTS  = hasRequirements.toString()
                    env.DV_HAS_MANAGE_PY     = hasManagePy.toString()

                    // Determine project type
                    def type = 'unknown'
                    if (hasPomXml || hasGradleBuild) {
                        type = 'java'
                    } else if (hasManagePy) {
                        type = 'python-django'
                    } else if (hasRequirements || hasSetupPy || hasPyproject) {
                        type = 'python'
                    } else if (hasRootPkg) {
                        def pkg
                        dir(targetDir) { pkg = readJSON file: 'package.json' }
                        type = ((pkg?.scripts?.build ?: '') != '')
                            ? 'nodejs-frontend'
                            : 'nodejs-backend'
                    } else if (hasBackendPkg || hasFrontendPkg) {
                        type = 'nodejs-monorepo'
                    } else if (hasDockerfile) {
                        type = 'dockerfile-only'
                    } else {
                        error("No recognisable project structure found in ${params.REPO_URL} " +
                              "(target dir: ${targetDir}). " +
                              "Expected: package.json, pom.xml, requirements.txt, or Dockerfile.")
                    }
                    env.DV_PROJECT_TYPE = type
                    echo "Detected project type: ${type}"

                    // Derive safe Docker image name from repo URL
                    // e.g. https://github.com/user/My-App.git  ->  my-app
                    def rawName = params.REPO_URL
                        .replaceAll(/.*\//, '')
                        .replaceAll(/\.git$/, '')
                    env.DV_IMAGE_NAME = rawName.toLowerCase()
                        .replaceAll(/[^a-z0-9]+/, '-')
                        .replaceAll(/^-+|-+$/, '')

                    echo "Image name  : ${env.DV_IMAGE_NAME}:${env.BUILD_NUMBER}"
                    echo "Detection complete."
                }
            }
        }

        // -- Stage 3: Install Dependencies ------------------------
        stage('Install Dependencies') {
            steps {
                echo "=========================================="
                echo " STAGE 3: Install Dependencies"
                echo " Project type: ${env.DV_PROJECT_TYPE}"
                echo "=========================================="

                script {
                    def type = env.DV_PROJECT_TYPE

                    // Node.js
                    if (type == 'nodejs-frontend' || type == 'nodejs-backend') {
                        def cmd = fileExists('package-lock.json') ? 'npm ci' : 'npm install'
                        echo "Running ${cmd} (root)..."
                        if (isUnix()) { sh cmd } else { bat cmd }
                        echo "Root Node.js dependencies installed"
                    }
                    if (type == 'nodejs-monorepo') {
                        if (env.DV_HAS_BACKEND_PKG == 'true') {
                            def cmd = fileExists('Backend/package-lock.json') ? 'npm ci' : 'npm install'
                            dir('Backend') { if (isUnix()) { sh cmd } else { bat cmd } }
                            echo "Backend dependencies installed"
                        }
                        if (env.DV_HAS_FRONTEND_PKG == 'true') {
                            def cmd = fileExists('Frontend/package-lock.json') ? 'npm ci' : 'npm install'
                            dir('Frontend') { if (isUnix()) { sh cmd } else { bat cmd } }
                            echo "Frontend dependencies installed"
                        }
                    }

                    // Python
                    if (type == 'python' || type == 'python-django') {
                        if (env.DV_HAS_REQUIREMENTS == 'true') {
                            echo "Installing Python dependencies..."
                            if (isUnix()) { sh 'pip install -r requirements.txt --quiet' }
                            else          { bat 'pip install -r requirements.txt --quiet' }
                            echo "Python dependencies installed"
                        } else {
                            echo "No requirements.txt -- skipping pip install"
                        }
                    }

                    // Java
                    if (type == 'java') {
                        if (env.DV_HAS_POM == 'true') {
                            echo "Resolving Maven dependencies..."
                            if (isUnix()) { sh 'mvn dependency:resolve -q' }
                            else          { bat 'mvn dependency:resolve -q' }
                            echo "Maven dependencies resolved"
                        } else if (env.DV_HAS_GRADLE == 'true') {
                            echo "Resolving Gradle dependencies..."
                            if (isUnix()) { sh './gradlew dependencies --quiet' }
                            else          { bat 'gradlew dependencies --quiet' }
                            echo "Gradle dependencies resolved"
                        }
                    }

                    if (type == 'dockerfile-only') {
                        echo "Dockerfile-only project -- no install step needed."
                    }
                }
            }
        }

        // -- Stage 4: Build ---------------------------------------
        stage('Build') {
            steps {
                echo "=========================================="
                echo " STAGE 4: Build"
                echo " Project type: ${env.DV_PROJECT_TYPE}"
                echo "=========================================="

                script {
                    def type = env.DV_PROJECT_TYPE

                    if (type == 'nodejs-frontend') {
                        echo "Building Node.js frontend..."
                        if (isUnix()) { sh 'npm run build' } else { bat 'npm run build' }
                        echo "Frontend build complete"
                    } else if (type == 'nodejs-backend') {
                        echo "Node.js backend -- no compile step required."
                    } else if (type == 'nodejs-monorepo') {
                        if (env.DV_HAS_FRONTEND_PKG == 'true') {
                            def pkg = readJSON file: 'Frontend/package.json'
                            if ((pkg?.scripts?.build ?: '') != '') {
                                dir('Frontend') {
                                    if (isUnix()) { sh 'npm run build' } else { bat 'npm run build' }
                                }
                                echo "Frontend build complete"
                            }
                        }
                    } else if (type == 'python' || type == 'python-django') {
                        echo "Python -- no compile step required."
                    } else if (type == 'java') {
                        if (env.DV_HAS_POM == 'true') {
                            echo "Building with Maven..."
                            if (isUnix()) { sh 'mvn package -DskipTests -q' }
                            else          { bat 'mvn package -DskipTests -q' }
                            echo "Maven build complete"
                        } else if (env.DV_HAS_GRADLE == 'true') {
                            echo "Building with Gradle..."
                            if (isUnix()) { sh './gradlew build -x test --quiet' }
                            else          { bat 'gradlew build -x test --quiet' }
                            echo "Gradle build complete"
                        }
                    } else {
                        echo "Dockerfile-only or unknown -- build in Docker stage."
                    }
                }
            }
        }

        // -- Stage 5: Docker Build --------------------------------
        // Uses the repo Dockerfile when present.
        // Otherwise auto-generates one based on detected project type.
        stage('Docker Build') {
            steps {
                echo "=========================================="
                echo " STAGE 5: Docker Build"
                echo " Project type: ${env.DV_PROJECT_TYPE}"
                echo " Target dir  : ${env.DV_TARGET_DIR}"
                echo "=========================================="

                script {
                    def type      = env.DV_PROJECT_TYPE
                    def targetDir = env.DV_TARGET_DIR ?: '.'
                    def imageName = "${env.DV_IMAGE_NAME}:${env.BUILD_NUMBER}"
                    // Build context defaults to TARGET_DIR; may be overridden below
                    def buildCtx  = targetDir
                    def appPort   = '3000'

                    // 1. Locate or generate a Dockerfile
                    // Run all file checks inside targetDir
                    dir(targetDir) {

                        if (env.DV_HAS_DOCKERFILE == 'true') {
                            def dfContent = readFile('Dockerfile')
                            def m = (dfContent =~ /(?m)^EXPOSE\s+(\d+)/)
                            appPort = m ? m[0][1] : '3000'
                            echo "Using existing Dockerfile (detected port: ${appPort})."

                        } else if (env.DV_HAS_FRONTEND_DF == 'true') {
                            buildCtx = targetDir == '.' ? 'Frontend' : "${targetDir}\\Frontend"
                            appPort  = '80'
                            echo "Using Frontend/Dockerfile."

                        } else if (env.DV_HAS_BACKEND_DF == 'true') {
                            buildCtx = targetDir == '.' ? 'Backend' : "${targetDir}\\Backend"
                            appPort  = '3000'
                            echo "Using Backend/Dockerfile."

                        } else {
                            echo "No Dockerfile found -- auto-generating for type: ${type}"
                            def dockerfile = ''

                            if (type == 'nodejs-frontend') {
                                def pkg    = readJSON file: 'package.json'
                                def outDir = pkg?.config?.outputDir ?: 'dist'
                                dockerfile = "FROM node:22-alpine AS build\n" +
                                             "WORKDIR /app\n" +
                                             "COPY package*.json ./\n" +
                                             "RUN npm install\n" +
                                             "COPY . .\n" +
                                             "RUN npm run build\n" +
                                             "\n" +
                                             "FROM nginx:alpine\n" +
                                             "COPY --from=build /app/${outDir} /usr/share/nginx/html\n" +
                                             "EXPOSE 80\n" +
                                             "CMD [\"nginx\", \"-g\", \"daemon off;\"]\n"
                                appPort = '80'

                            } else if (type == 'nodejs-backend') {
                                def pkg       = readJSON file: 'package.json'
                                def mainEntry = pkg?.main ?: 'index.js'
                                dockerfile = "FROM node:22-alpine\n" +
                                             "WORKDIR /app\n" +
                                             "COPY package*.json ./\n" +
                                             "RUN npm install --omit=dev\n" +
                                             "COPY . .\n" +
                                             "EXPOSE 3000\n" +
                                             "CMD [\"node\", \"${mainEntry}\"]\n"
                                appPort = '3000'

                            } else if (type == 'nodejs-monorepo') {
                                dockerfile = "FROM node:22-alpine\n" +
                                             "WORKDIR /app\n" +
                                             "COPY Backend/package*.json ./\n" +
                                             "RUN npm install --omit=dev\n" +
                                             "COPY Backend/ ./\n" +
                                             "EXPOSE 5000\n" +
                                             "CMD [\"node\", \"src/server.js\"]\n"
                                appPort = '5000'

                            } else if (type == 'python-django') {
                                dockerfile = "FROM python:3.11-slim\n" +
                                             "WORKDIR /app\n" +
                                             "COPY requirements.txt ./\n" +
                                             "RUN pip install --no-cache-dir -r requirements.txt\n" +
                                             "COPY . .\n" +
                                             "EXPOSE 8000\n" +
                                             "CMD [\"python\", \"manage.py\", \"runserver\", \"0.0.0.0:8000\"]\n"
                                appPort = '8000'

                            } else if (type == 'python') {
                                def hasFastapi = env.DV_HAS_REQUIREMENTS == 'true' &&
                                    readFile('requirements.txt').toLowerCase().contains('fastapi')
                                def entry = fileExists('main.py') ? 'main.py' :
                                            fileExists('app.py')  ? 'app.py'  : 'server.py'
                                if (hasFastapi) {
                                    dockerfile = "FROM python:3.11-slim\n" +
                                                 "WORKDIR /app\n" +
                                                 "COPY requirements.txt ./\n" +
                                                 "RUN pip install --no-cache-dir -r requirements.txt\n" +
                                                 "COPY . .\n" +
                                                 "EXPOSE 8000\n" +
                                                 "CMD [\"uvicorn\", \"main:app\", \"--host\", \"0.0.0.0\", \"--port\", \"8000\"]\n"
                                } else {
                                    dockerfile = "FROM python:3.11-slim\n" +
                                                 "WORKDIR /app\n" +
                                                 "COPY requirements*.txt ./\n" +
                                                 "RUN pip install --no-cache-dir -r requirements.txt 2>/dev/null || true\n" +
                                                 "COPY . .\n" +
                                                 "EXPOSE 8000\n" +
                                                 "CMD [\"python\", \"${entry}\"]\n"
                                }
                                appPort = '8000'

                            } else if (type == 'java') {
                                if (env.DV_HAS_POM == 'true') {
                                    dockerfile = "FROM maven:3.9-eclipse-temurin-17 AS build\n" +
                                                 "WORKDIR /app\n" +
                                                 "COPY pom.xml ./\n" +
                                                 "RUN mvn dependency:go-offline -q 2>/dev/null || true\n" +
                                                 "COPY src ./src\n" +
                                                 "RUN mvn package -DskipTests -q\n" +
                                                 "\n" +
                                                 "FROM eclipse-temurin:17-jre-alpine\n" +
                                                 "WORKDIR /app\n" +
                                                 "COPY --from=build /app/target/*.jar app.jar\n" +
                                                 "EXPOSE 8080\n" +
                                                 "CMD [\"java\", \"-jar\", \"app.jar\"]\n"
                                } else {
                                    dockerfile = "FROM gradle:8-jdk17 AS build\n" +
                                                 "WORKDIR /app\n" +
                                                 "COPY . .\n" +
                                                 "RUN gradle build -x test --quiet\n" +
                                                 "\n" +
                                                 "FROM eclipse-temurin:17-jre-alpine\n" +
                                                 "WORKDIR /app\n" +
                                                 "COPY --from=build /app/build/libs/*.jar app.jar\n" +
                                                 "EXPOSE 8080\n" +
                                                 "CMD [\"java\", \"-jar\", \"app.jar\"]\n"
                                }
                                appPort = '8080'

                            } else {
                                echo "Unknown project type (${type}) -- cannot auto-generate Dockerfile."
                                env.DV_DOCKER_BUILT = 'false'
                                return
                            }

                            writeFile file: 'Dockerfile', text: dockerfile
                            echo "Dockerfile auto-generated (port ${appPort})."
                        } // end: no Dockerfile found

                    } // end: dir(targetDir)

                    env.DV_APP_PORT = appPort

                    // 2. Build the Docker image
                    echo "Building image : ${imageName}"
                    echo "Context        : ${buildCtx}"
                    bat "${env.DOCKER_BIN} info"
                    bat "${env.DOCKER_BIN} build -t ${imageName} ${buildCtx}"

                    env.DV_DOCKER_BUILT = 'true'
                    env.DV_IMAGE_FULL   = imageName
                    echo "Docker image built: ${imageName}"
                }
            }
        }

        // -- Stage 6: Deploy to Kubernetes ------------------------
        // Loads the image into Minikube and applies a generated
        // Deployment + NodePort Service manifest.
        stage('Deploy to Kubernetes') {
            when {
                expression { env.DV_DOCKER_BUILT == 'true' }
            }
            steps {
                echo "=========================================="
                echo " STAGE 6: Deploy to Kubernetes"
                echo "=========================================="

                script {
                    def appName   = env.DV_IMAGE_NAME
                    def imageName = env.DV_IMAGE_FULL
                    def appPort   = env.DV_APP_PORT ?: '3000'

                    // Load image into Minikube's containerd
                    echo "Loading ${imageName} into Minikube..."
                    bat "minikube image load ${imageName}"

                    // Generate Deployment + NodePort Service manifest
                    def manifest = """
apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${appName}
  labels:
    app: ${appName}
    managed-by: deployverse
spec:
  replicas: 1
  selector:
    matchLabels:
      app: ${appName}
  template:
    metadata:
      labels:
        app: ${appName}
        managed-by: deployverse
    spec:
      containers:
      - name: app
        image: ${imageName}
        imagePullPolicy: Never
        ports:
        - containerPort: ${appPort}
        resources:
          limits:
            memory: "512Mi"
            cpu: "500m"
          requests:
            memory: "128Mi"
            cpu: "100m"
---
apiVersion: v1
kind: Service
metadata:
  name: ${appName}
  labels:
    managed-by: deployverse
spec:
  selector:
    app: ${appName}
  ports:
  - port: 80
    targetPort: ${appPort}
    protocol: TCP
  type: NodePort
"""
                    writeFile file: 'dv-deploy.yaml', text: manifest
                    bat "kubectl apply -f dv-deploy.yaml"

                    // Wait for rollout
                    bat "kubectl rollout status deployment/${appName} --timeout=120s"

                    // Build access URL from minikube ip + assigned NodePort
                    // (minikube service --url blocks on Docker-driver Windows)
                    def nodePort = bat(
                        script: "kubectl get svc ${appName} -o jsonpath=\"{.spec.ports[0].nodePort}\"",
                        returnStdout: true
                    ).trim().tokenize('\n').last().trim()

                    def minikubeIp = bat(
                        script: 'minikube ip',
                        returnStdout: true
                    ).trim().tokenize('\n').last().trim()

                    def url = "http://${minikubeIp}:${nodePort}"
                    env.DV_DEPLOY_URL  = url
                    env.DV_NODE_PORT   = nodePort
                    env.DV_MINIKUBE_IP = minikubeIp

                    echo "=========================================="
                    echo " DEPLOYED: ${appName}"
                    echo "    Image    : ${imageName}"
                    echo "    Port     : container:${appPort} -> NodePort:${nodePort}"
                    echo "    URL      : ${url}"
                    echo "    Windows  : minikube service ${appName} --url"
                    echo "=========================================="
                }
            }
        }

        // -- Stage 7: Report --------------------------------------
        // Prints a final summary and sets currentBuild.description
        // so the frontend can retrieve the deploy URL via Jenkins API:
        // GET /job/<job>/lastBuild/api/json?tree=description
        stage('Report') {
            steps {
                script {
                    def deployed  = env.DV_DEPLOY_URL   ?: 'not deployed'
                    def image     = env.DV_IMAGE_FULL    ?: 'not built'
                    def type      = env.DV_PROJECT_TYPE  ?: 'unknown'
                    def targetDir = env.DV_TARGET_DIR    ?: '.'

                    echo "=========================================="
                    echo " STAGE 7: Pipeline Complete"
                    echo " Build     : #${env.BUILD_NUMBER}"
                    echo " Repo      : ${params.REPO_URL}"
                    echo " Branch    : ${params.BRANCH}"
                    echo " Target Dir: ${params.TARGET_DIR}"
                    echo " Type      : ${type}"
                    echo " Image     : ${image}"
                    echo " Deployed  : ${deployed}"
                    echo " Result    : ${currentBuild.currentResult}"
                    echo "=========================================="

                    // Store deploy info in build description -- readable via:
                    // GET /api/json?tree=description  on lastBuild or build N
                    def repoShort = params.REPO_URL
                        .replaceAll(/.*github\.com\//, '')
                        .replaceAll(/\.git$/, '')
                    currentBuild.description =
                        "repo=${repoShort} | " +
                        "type=${type} | " +
                        "dir=${targetDir} | " +
                        "image=${image} | " +
                        "url=${deployed}"
                }
            }
        }

    } // end stages

    // -- Post-build -----------------------------------------------
    post {
        success {
            echo "BUILD SUCCEEDED -- ${params.REPO_URL} deployed successfully."
        }
        failure {
            echo "BUILD FAILED -- check the stage logs above for the error."
        }
        always {
            echo "Full console: ${env.BUILD_URL}console"
        }
    }

}
