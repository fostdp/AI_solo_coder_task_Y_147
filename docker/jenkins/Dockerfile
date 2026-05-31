FROM jenkins/jenkins:lts-jdk11

USER root

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    wget \
    git \
    build-essential \
    libssl-dev \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL https://deb.nodesource.com/setup_16.x | bash - && \
    apt-get install -y nodejs && \
    rm -rf /var/lib/apt/lists/*

RUN npm install -g npm@latest

RUN jenkins-plugin-cli --plugins \
    git \
    workflow-aggregator \
    pipeline-stage-view \
    credentials \
    credentials-binding \
    ssh-agent \
    docker-workflow \
    docker-plugin \
    blueocean \
    github \
    github-branch-source \
    email-ext \
    slack \
    build-timeout \
    timestamper \
    ws-cleanup \
    parameterized-trigger \
    copyartifact \
    rebuild \
    build-discarder

USER jenkins

ENV JAVA_OPTS="-Djenkins.install.runSetupWizard=false"

COPY --chown=jenkins:jenkins jenkins-config.xml /var/jenkins_home/jenkins.config.xml

EXPOSE 8080 50000

VOLUME ["/var/jenkins_home"]

CMD ["jenkins.sh"]
