"use strict";
const {parentPort,workerData}=require("node:worker_threads");
const {processGroups}=require("./core.cjs");
parentPort.postMessage(processGroups(workerData));
