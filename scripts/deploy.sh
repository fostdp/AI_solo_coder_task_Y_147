#!/bin/bash

set -e

APP_NAME="die-casting-main-app"
APP_PORT=3000
DEPLOY_DIR="/opt/die-casting-monitor"
BACKUP_DIR="/opt/die-casting-monitor/backups"
PID_FILE="/tmp/${APP_NAME}.pid"
LOG_FILE="/var/log/${APP_NAME}.log"

echo "========================================="
echo "  压铸模具监测系统 - 部署脚本"
echo "  $(date)"
echo "========================================="

check_root() {
    if [ "$(id -u)" -ne 0 ]; then
        echo "错误: 需要root权限执行此脚本"
        exit 1
    fi
}

backup_database() {
    echo "[1/5] 备份数据库..."
    
    mkdir -p "${BACKUP_DIR}"
    
    BACKUP_FILE="${BACKUP_DIR}/backup_$(date +%Y%m%d_%H%M%S).tar.gz"
    
    if [ -f "die_casting.db" ] || [ -f "material_library.db" ]; then
        tar -czf "${BACKUP_FILE}" \
            die_casting.db \
            material_library.db \
            archives/ 2>/dev/null || true
        
        echo "  备份完成: ${BACKUP_FILE}"
        ls -lh "${BACKUP_FILE}"
    else
        echo "  未找到数据库文件，跳过备份"
    fi
}

stop_service() {
    echo "[2/5] 停止现有服务..."
    
    if [ -f "${PID_FILE}" ]; then
        PID=$(cat "${PID_FILE}")
        if kill -0 "${PID}" 2>/dev/null; then
            echo "  停止进程: ${PID}"
            kill "${PID}"
            sleep 2
            
            if kill -0 "${PID}" 2>/dev/null; then
                echo "  强制终止进程: ${PID}"
                kill -9 "${PID}"
            fi
        fi
        rm -f "${PID_FILE}"
    fi
    
    pkill -f "node.*server.js" 2>/dev/null || true
    sleep 1
    
    echo "  服务已停止"
}

install_dependencies() {
    echo "[3/5] 安装依赖..."
    
    if [ -d "micro-frontends/main-app" ]; then
        cd micro-frontends/main-app
        
        if [ -f "package.json" ]; then
            npm install --production=true
            echo "  依赖安装完成"
        fi
        
        cd ../..
    fi
}

start_service() {
    echo "[4/5] 启动服务..."
    
    mkdir -p "$(dirname "${LOG_FILE}")"
    
    nohup node micro-frontends/main-app/server.js > "${LOG_FILE}" 2>&1 &
    PID=$!
    
    echo "${PID}" > "${PID_FILE}"
    
    sleep 3
    
    if kill -0 "${PID}" 2>/dev/null; then
        echo "  服务已启动，PID: ${PID}"
    else
        echo "  错误: 服务启动失败"
        tail -20 "${LOG_FILE}" 2>/dev/null || true
        exit 1
    fi
}

health_check() {
    echo "[5/5] 健康检查..."
    
    MAX_RETRIES=10
    RETRY=0
    
    while [ ${RETRY} -lt ${MAX_RETRIES} ]; do
        if curl -s -f "http://localhost:${APP_PORT}/api/health" > /dev/null 2>&1; then
            echo "  健康检查通过"
            
            HEALTH_RESULT=$(curl -s "http://localhost:${APP_PORT}/api/health")
            echo "  ${HEALTH_RESULT}"
            
            return 0
        fi
        
        RETRY=$((RETRY + 1))
        echo "  重试 (${RETRY}/${MAX_RETRIES})..."
        sleep 2
    done
    
    echo "  错误: 健康检查失败"
    tail -20 "${LOG_FILE}" 2>/dev/null || true
    return 1
}

rollback() {
    echo "执行回滚操作..."
    
    if [ -d "${DEPLOY_DIR}/releases" ]; then
        PREVIOUS_VERSION=$(ls -t "${DEPLOY_DIR}/releases/" | head -2 | tail -1)
        
        if [ -n "${PREVIOUS_VERSION}" ]; then
            echo "  回滚到版本: ${PREVIOUS_VERSION}"
            
            stop_service
            
            rm -rf "${DEPLOY_DIR}/current"
            ln -sf "${DEPLOY_DIR}/releases/${PREVIOUS_VERSION}" "${DEPLOY_DIR}/current"
            
            start_service
            health_check
            
            echo "  回滚完成"
        else
            echo "  错误: 没有找到上一版本"
            exit 1
        fi
    else
        echo "  错误: 未找到发布目录"
        exit 1
    fi
}

case "${1}" in
    deploy)
        check_root
        backup_database
        stop_service
        install_dependencies
        start_service
        health_check
        ;;
    rollback)
        check_root
        rollback
        ;;
    start)
        start_service
        health_check
        ;;
    stop)
        stop_service
        ;;
    restart)
        stop_service
        start_service
        health_check
        ;;
    status)
        if [ -f "${PID_FILE}" ]; then
            PID=$(cat "${PID_FILE}")
            if kill -0 "${PID}" 2>/dev/null; then
                echo "服务运行中，PID: ${PID}"
            else
                echo "服务未运行 (PID文件存在但进程不存在)"
            fi
        else
            echo "服务未运行"
        fi
        ;;
    backup)
        backup_database
        ;;
    *)
        echo "用法: $0 {deploy|rollback|start|stop|restart|status|backup}"
        exit 1
        ;;
esac

echo ""
echo "========================================="
echo "  操作完成"
echo "  $(date)"
echo "========================================="
