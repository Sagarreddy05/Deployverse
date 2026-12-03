
// ============================================================
// DeployVerse - Jenkins CI/CD Pipeline
// Frontend Build + Docker Image Creation + Verification
// ============================================================

pipeline {
    agent any

    parameters {
        string(
            name: 'REPO_URL',
            defaultValue: 'https://github.com/Sagarreddy05/Deployverse.git',
            description: 'GitHub repository URL'
        )

        string(
            name: 'BRANCH',
            defaultValue: 'main',
            description: 'Git branch'
        )

        string(
            name: 'TARGET_DIR',
            defaultValue: '.',
            description: 'Project directory'
        )
    }

    environment {
        NODE_ENV = 'ci'

        DOCKER_EXE = 'C:\\Users\\reddy\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin\\docker.exe'

        DOCKER_BIN = 'C:\\Users\\reddy\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin'
    }

    options {
        timeout(time: 30, unit: 'MINUTES')
        timestamps()
        skipDefaultCheckout(true)
    }

    stages {

        // ====================================================
        // STAGE 1: CHECKOUT
        // ====================================================

        stage('Checkout') {
            steps {
                echo '========== STAGE 1: CHECKOUT =========='

                deleteDir()

                git branch: "${params.BRANCH}",
                    url: "${params.REPO_URL}"

                bat 'dir'
            }
        }

        // ====================================================
        // STAGE 2: VALIDATE PROJECT
        // ====================================================

        stage('Validate Project') {
            steps {
                script {

                    def targetDir = (params.TARGET_DIR ?: '.').trim()

                    if (!targetDir || targetDir == '/') {
                        targetDir = '.'
                    }

                    env.DV_TARGET_DIR = targetDir

                    def hasFrontend = false
                    def hasBackend = false
                    def hasRootPackage = false

                    dir(targetDir) {

                        hasFrontend = fileExists('Frontend/package.json')
                        hasBackend = fileExists('Backend/package.json')
                        hasRootPackage = fileExists('package.json')

                    }

                    env.DV_HAS_FRONTEND = hasFrontend.toString()
                    env.DV_HAS_BACKEND = hasBackend.toString()
                    env.DV_HAS_ROOT_PACKAGE = hasRootPackage.toString()

                    if (!hasFrontend && !hasRootPackage) {
                        error('Frontend package.json not found.')
                    }

                    echo "Target directory: ${targetDir}"
                    echo "Frontend found: ${hasFrontend}"
                    echo "Backend found: ${hasBackend}"

                    def repoName = params.REPO_URL
                        .tokenize('/')
                        .last()
                        .replaceAll(/\.git$/, '')
                        .toLowerCase()
                        .replaceAll(/[^a-z0-9]+/, '-')
                        .replaceAll(/^-+|-+$/, '')

                    env.DV_IMAGE_NAME = repoName

                    echo "Docker image name: ${repoName}"
                }
            }
        }

        // ====================================================
        // STAGE 3: INSTALL DEPENDENCIES
        // ====================================================

        stage('Install Dependencies') {
            steps {
                script {

                    def targetDir = env.DV_TARGET_DIR

                    echo '========== STAGE 3: INSTALL DEPENDENCIES =========='

                    if (env.DV_HAS_BACKEND == 'true') {

                        dir("${targetDir}/Backend") {

                            if (fileExists('package-lock.json')) {
                                bat 'npm ci'
                            } else {
                                bat 'npm install'
                            }
                        }

                        echo 'Backend dependencies installed.'
                    }

                    if (env.DV_HAS_FRONTEND == 'true') {

                        dir("${targetDir}/Frontend") {

                            if (fileExists('package-lock.json')) {
                                bat 'npm ci'
                            } else {
                                bat 'npm install'
                            }
                        }

                        echo 'Frontend dependencies installed.'
                    }

                    if (env.DV_HAS_FRONTEND != 'true' &&
                        env.DV_HAS_ROOT_PACKAGE == 'true') {

                        dir(targetDir) {

                            if (fileExists('package-lock.json')) {
                                bat 'npm ci'
                            } else {
                                bat 'npm install'
                            }
                        }
                    }
                }
            }
        }

        // ====================================================
        // STAGE 4: FRONTEND BUILD
        // ====================================================

        stage('Build') {
            steps {
                script {

                    def targetDir = env.DV_TARGET_DIR

                    echo '========== STAGE 4: FRONTEND BUILD =========='

                    if (env.DV_HAS_FRONTEND == 'true') {

                        dir("${targetDir}/Frontend") {
                            bat 'npm run build'
                        }

                    } else {

                        dir(targetDir) {
                            bat 'npm run build'
                        }
                    }

                    echo 'Frontend build completed successfully.'
                }
            }
        }

        // ====================================================
        // STAGE 5: DOCKER BUILD
        // ====================================================

        stage('Docker Build') {
            steps {
                script {

                    echo '========== STAGE 5: DOCKER BUILD =========='

                    def dockerExe = env.DOCKER_EXE
                    def targetDir = env.DV_TARGET_DIR

                    def frontendDir = env.DV_HAS_FRONTEND == 'true'
                        ? (targetDir == '.' ? 'Frontend' : "${targetDir}/Frontend")
                        : targetDir

                    def dockerfilePath = "${frontendDir}/Dockerfile"

                    def imageName =
                        "${env.DV_IMAGE_NAME}:${env.BUILD_NUMBER}"

                    def latestImage =
                        "${env.DV_IMAGE_NAME}:latest"

                    withEnv(["PATH+DOCKER=${env.DOCKER_BIN}"]) {

                        // Check Docker executable
                        echo 'Checking Docker executable...'

                        bat """
@echo off
if not exist "${dockerExe}" (
    echo ERROR: Docker executable not found.
    exit /b 1
)
"""

                        // Docker version check
                        bat "\"${dockerExe}\" --version"

                        // Docker Engine connectivity check
                        bat "\"${dockerExe}\" info"

                        // Generate Dockerfile if missing
                        if (!fileExists(dockerfilePath)) {

                            echo 'Dockerfile not found. Generating CI Dockerfile.'

                            def generatedDockerfile = """\
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
"""

                            dockerfilePath = "${frontendDir}/Dockerfile.ci"

                            writeFile(
                                file: dockerfilePath,
                                text: generatedDockerfile
                            )
                        }

                        echo "Dockerfile: ${dockerfilePath}"
                        echo "Build context: ${frontendDir}"
                        echo "Image: ${imageName}"

                        // Build Docker image
                        bat """
"${dockerExe}" build -f "${dockerfilePath}" -t "${imageName}" -t "${latestImage}" "${frontendDir}"
"""

                        // Verify Docker image
                        bat "\"${dockerExe}\" image inspect \"${imageName}\""

                        env.DV_DOCKER_BUILT = 'true'
                        env.DV_IMAGE_FULL = imageName

                        echo "Docker image created: ${imageName}"
                        echo "Latest image created: ${latestImage}"
                    }
                }
            }
        }

        // ====================================================
        // STAGE 6: DOCKER VERIFICATION
        // ====================================================

        stage('Docker Verification') {
            steps {
                script {

                    echo '========== STAGE 6: DOCKER VERIFICATION =========='

                    def dockerExe = env.DOCKER_EXE

                    withEnv(["PATH+DOCKER=${env.DOCKER_BIN}"]) {

                        // List Docker images
                        bat "\"${dockerExe}\" images"

                        // Inspect generated image
                        bat "\"${dockerExe}\" image inspect \"${env.DV_IMAGE_FULL}\""
                    }

                    echo 'Docker image verification successful.'
                }
            }
        }

        // ====================================================
        // STAGE 7: REPORT
        // ====================================================

        stage('Report') {
            steps {
                script {

                    echo '========== DEPLOYVERSE PIPELINE REPORT =========='

                    echo "Repository: ${params.REPO_URL}"
                    echo "Branch: ${params.BRANCH}"
                    echo "Build Number: ${env.BUILD_NUMBER}"
                    echo "Docker Image: ${env.DV_IMAGE_FULL}"
                    echo "Result: ${currentBuild.currentResult}"

                    currentBuild.description =
                        "Image=${env.DV_IMAGE_FULL} | " +
                        "Repo=${params.REPO_URL} | " +
                        "Docker Build Successful"

                }
            }
        }
    }

    // ========================================================
    // POST BUILD ACTIONS
    // ========================================================

    post {

        success {
            echo '======================================'
            echo 'DEPLOYVERSE CI/CD PIPELINE SUCCESSFUL!'
            echo 'Docker image created and verified.'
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
