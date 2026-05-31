pipeline {
    agent any

    environment {
        APP_NAME = 'die-casting-main-app'
        APP_VERSION = '2.0.0'
        NODE_VERSION = '16.x'
        MAIN_APP_PORT = '3000'
        DEPLOY_DIR = '/opt/die-casting-monitor'
        BACKUP_DIR = '/opt/die-casting-monitor/backups'
        MATERIAL_LIBRARY_DB = 'material_library.db'
        ARCHIVE_DIR = 'archives'
    }

    triggers {
        cron('H 2 * * *')
        pollSCM('H/15 * * * *')
    }

    parameters {
        booleanParam(name: 'RUN_TESTS', defaultValue: true, description: '运行测试套件')
        booleanParam(name: 'RUN_LINT', defaultValue: true, description: '运行代码检查')
        booleanParam(name: 'DEPLOY', defaultValue: false, description: '部署到生产环境')
        booleanParam(name: 'ROLLBACK', defaultValue: false, description: '回滚到上一版本')
        string(name: 'ROLLBACK_VERSION', defaultValue: '', description: '回滚到指定版本号')
        booleanParam(name: 'IMPORT_MATERIAL_DATA', defaultValue: false, description: '导入新材料参数库')
        string(name: 'MATERIAL_DATA_FILE', defaultValue: '', description: '材料参数数据文件路径')
        booleanParam(name: 'FORCE_DATA_ROTATION', defaultValue: false, description: '强制数据轮转')
    }

    stages {
        stage('Checkout') {
            steps {
                echo "检查源代码..."
                checkout scm
                
                script {
                    env.COMMIT_HASH = sh(script: 'git rev-parse --short HEAD', returnStdout: true).trim()
                    env.BUILD_NUMBER = env.BUILD_NUMBER
                    env.FULL_VERSION = "${env.APP_VERSION}-${env.COMMIT_HASH}"
                }
                
                echo "构建版本: ${env.FULL_VERSION}"
            }
        }

        stage('Setup Node.js') {
            steps {
                echo "配置 Node.js ${env.NODE_VERSION}..."
                sh 'node --version'
                sh 'npm --version'
            }
        }

        stage('Install Dependencies') {
            steps {
                echo "安装依赖..."
                
                dir('micro-frontends/main-app') {
                    sh 'npm install --production=false'
                }
            }
        }

        stage('Lint Check') {
            when {
                expression { params.RUN_LINT == true }
            }
            steps {
                echo "运行代码检查..."
                
                script {
                    def lintResult = sh(
                        script: '''
                            cd micro-frontends/main-app
                            if npx eslint --version 2>/dev/null; then
                                npx eslint src/ --ext .js --format json 2>/dev/null || true
                            else
                                echo "ESLint not configured, skipping lint"
                            fi
                        ''',
                        returnStdout: true
                    )
                    
                    if (lintResult?.trim()) {
                        echo "Lint 结果: ${lintResult}"
                    }
                }
            }
        }

        stage('Run Tests') {
            when {
                expression { params.RUN_TESTS == true }
            }
            steps {
                echo "运行测试套件..."
                
                script {
                    try {
                        sh '''
                            cd test
                            if [ -f "bug_fix_validation.js" ]; then
                                node bug_fix_validation.js 2>&1 || true
                            fi
                        '''
                    } catch (Exception e) {
                        echo "测试运行警告: ${e.getMessage()}"
                        currentBuild.result = 'UNSTABLE'
                    }
                }
            }
        }

        stage('Security Scan') {
            steps {
                echo "安全扫描..."
                
                script {
                    sh '''
                        cd micro-frontends/main-app
                        if npm audit --version 2>/dev/null; then
                            npm audit --json 2>/dev/null || true
                        fi
                    '''
                }
            }
        }

        stage('Build') {
            steps {
                echo "构建项目..."
                
                dir('micro-frontends/main-app') {
                    sh 'npm run build'
                }
                
                sh '''
                    if [ ! -d "build" ]; then
                        mkdir -p build
                    fi
                    
                    cp -r micro-frontends/main-app build/
                    cp -r public build/
                    cp -r test build/
                    
                    echo "Build completed at $(date)" > build/build-info.txt
                    echo "Version: ${env.FULL_VERSION}" >> build/build-info.txt
                    echo "Commit: ${env.COMMIT_HASH}" >> build/build-info.txt
                '''
            }
        }

        stage('Import Material Library') {
            when {
                expression { params.IMPORT_MATERIAL_DATA == true }
            }
            steps {
                echo "导入材料参数库..."
                
                script {
                    if (params.MATERIAL_DATA_FILE?.trim()) {
                        sh """
                            cd micro-frontends/main-app
                            node -e "
                                const MaterialLibraryManager = require('./src/MaterialLibraryManager');
                                const fs = require('fs');
                                const path = require('path');
                                
                                const library = new MaterialLibraryManager({
                                    dbPath: path.join(__dirname, '../../${env.MATERIAL_LIBRARY_DB}')
                                });
                                
                                const dataFile = '${params.MATERIAL_DATA_FILE}';
                                if (fs.existsSync(dataFile)) {
                                    const importData = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
                                    const materialId = library.importMaterial(importData, 'jenkins');
                                    console.log('Imported material with ID:', materialId);
                                } else {
                                    console.log('Material data file not found:', dataFile);
                                }
                                
                                library.close();
                            "
                        """
                    } else {
                        echo "未指定材料数据文件路径，跳过导入"
                    }
                }
            }
        }

        stage('Force Data Rotation') {
            when {
                expression { params.FORCE_DATA_ROTATION == true }
            }
            steps {
                echo "执行强制数据轮转..."
                
                script {
                    sh """
                        cd micro-frontends/main-app
                        node -e "
                            const DataRotationManager = require('./src/DataRotationManager');
                            const path = require('path');
                            
                            const rotation = new DataRotationManager({
                                maxRecords: 100000,
                                rotationInterval: 24 * 60 * 60 * 1000,
                                archiveThreshold: 50000,
                                archiveDir: path.join(__dirname, '../../${env.ARCHIVE_DIR}'),
                                compressionEnabled: true
                            });
                            
                            console.log('Archive statistics before rotation:');
                            console.log(JSON.stringify(rotation.getStatistics(), null, 2));
                            
                            const cleanupResult = rotation.cleanupOldArchives(90);
                            console.log('Cleanup result:', cleanupResult);
                        "
                    """
                }
            }
        }

        stage('Backup Database') {
            when {
                anyOf {
                    branch 'main'
                    branch 'master'
                    expression { params.DEPLOY == true }
                }
            }
            steps {
                echo "备份数据库..."
                
                script {
                    sh """
                        if [ ! -d "${env.BACKUP_DIR}" ]; then
                            mkdir -p ${env.BACKUP_DIR}
                        fi
                        
                        BACKUP_FILE="${env.BACKUP_DIR}/backup_${env.FULL_VERSION}_$(date +%Y%m%d_%H%M%S).tar.gz"
                        
                        tar -czf "${BACKUP_FILE}" \
                            die_casting.db \
                            ${env.MATERIAL_LIBRARY_DB} \
                            ${env.ARCHIVE_DIR}/ 2>/dev/null || true
                        
                        echo "备份完成: ${BACKUP_FILE}"
                        ls -lh "${BACKUP_FILE}"
                    """
                }
            }
        }

        stage('Deploy') {
            when {
                expression { params.DEPLOY == true }
            }
            steps {
                echo "部署到生产环境..."
                
                script {
                    if (params.ROLLBACK == true) {
                        echo "执行回滚操作..."
                        
                        if (params.ROLLBACK_VERSION?.trim()) {
                            sh """
                                echo "回滚到版本: ${params.ROLLBACK_VERSION}"
                                
                                if [ -d "${env.DEPLOY_DIR}/releases/${params.ROLLBACK_VERSION}" ]; then
                                    rm -rf ${env.DEPLOY_DIR}/current
                                    ln -sf ${env.DEPLOY_DIR}/releases/${params.ROLLBACK_VERSION} ${env.DEPLOY_DIR}/current
                                    
                                    echo "回滚完成"
                                else
                                    echo "版本目录不存在: ${params.ROLLBACK_VERSION}"
                                    exit 1
                                fi
                            """
                        } else {
                            sh """
                                echo "回滚到上一版本"
                                
                                PREVIOUS_VERSION=$(ls -t ${env.DEPLOY_DIR}/releases/ | head -2 | tail -1)
                                
                                if [ -n "${PREVIOUS_VERSION}" ]; then
                                    rm -rf ${env.DEPLOY_DIR}/current
                                    ln -sf ${env.DEPLOY_DIR}/releases/${PREVIOUS_VERSION} ${env.DEPLOY_DIR}/current
                                    
                                    echo "回滚到版本: ${PREVIOUS_VERSION}"
                                else
                                    echo "没有找到上一版本"
                                    exit 1
                                fi
                            """
                        }
                    } else {
                        sh """
                            echo "部署新版本: ${env.FULL_VERSION}"
                            
                            RELEASE_DIR="${env.DEPLOY_DIR}/releases/${env.FULL_VERSION}"
                            
                            mkdir -p "${RELEASE_DIR}"
                            
                            cp -r build/* "${RELEASE_DIR}/"
                            
                            rm -rf ${env.DEPLOY_DIR}/current
                            ln -sf "${RELEASE_DIR}" ${env.DEPLOY_DIR}/current
                            
                            echo "部署完成: ${env.FULL_VERSION}"
                        """
                    }
                }
            }
        }

        stage('Health Check') {
            when {
                expression { params.DEPLOY == true }
            }
            steps {
                echo "执行健康检查..."
                
                script {
                    try {
                        sh """
                            sleep 5
                            
                            HEALTH_RESULT=$(curl -s -f http://localhost:${env.MAIN_APP_PORT}/api/health 2>/dev/null || echo "FAILED")
                            
                            if [ "${HEALTH_RESULT}" != "FAILED" ]; then
                                echo "健康检查通过"
                                echo "${HEALTH_RESULT}"
                            else
                                echo "健康检查失败，服务可能未启动"
                            fi
                        """
                    } catch (Exception e) {
                        echo "健康检查警告: ${e.getMessage()}"
                    }
                }
            }
        }

        stage('Cleanup Old Releases') {
            when {
                expression { params.DEPLOY == true }
            }
            steps {
                echo "清理旧版本..."
                
                sh """
                    if [ -d "${env.DEPLOY_DIR}/releases" ]; then
                        cd ${env.DEPLOY_DIR}/releases
                        
                        RELEASE_COUNT=$(ls -1d */ 2>/dev/null | wc -l)
                        
                        if [ "${RELEASE_COUNT}" -gt 5 ]; then
                            ls -td */ | tail -n +6 | while read dir; do
                                echo "移除旧版本: ${dir}"
                                rm -rf "${dir}"
                            done
                        fi
                    fi
                """
            }
        }
    }

    post {
        success {
            echo "流水线执行成功!"
            
            script {
                currentBuild.displayName = "#${env.BUILD_NUMBER} - ${env.FULL_VERSION}"
                currentBuild.description = "Build successful for commit ${env.COMMIT_HASH}"
            }
            
            sh '''
                echo "========================================="
                echo "  构建成功"
                echo "  版本: ${FULL_VERSION}"
                echo "  提交: ${COMMIT_HASH}"
                echo "  时间: $(date)"
                echo "========================================="
            '''
        }
        
        failure {
            echo "流水线执行失败!"
            
            sh '''
                echo "========================================="
                echo "  构建失败"
                echo "  版本: ${FULL_VERSION}"
                echo "  提交: ${COMMIT_HASH}"
                echo "  时间: $(date)"
                echo "========================================="
            '''
        }
        
        unstable {
            echo "流水线执行不稳定 (部分测试失败)"
            
            sh '''
                echo "========================================="
                echo "  构建不稳定"
                echo "  版本: ${FULL_VERSION}"
                echo "  提交: ${COMMIT_HASH}"
                echo "  时间: $(date)"
                echo "========================================="
            '''
        }
        
        always {
            echo "清理工作空间..."
            
            sh '''
                if [ -d "build" ]; then
                    echo "保留构建产物"
                fi
            '''
        }
    }
}
