import 'mocha';
import {should, assert} from 'chai';
import {createServer} from "http";
import {AddressInfo} from "net";
import {BrowserSessionStateExtractionConfig, FactRequest, FactType, WebmateAPISession, WebmateAuthInfo, WebmateEnvironment} from "../index";
import {Dimension} from "../src/commonutils/Dimension";
import {BrowserSessionScreenshotExtractionConfig} from "../src/browsersession/browser-session-screenshot-extraction-config";
import {BrowserSessionWarmUpConfig} from "../src/browsersession/browser-session-warm-up-config";
should();

describe('Browser Session State Extraction Config Tests', function() {

    let refNonNull = {
        "stateId": "7dfaca76-9a99-4770-ad29-3731de31f241",
        "extractionDelay": 1,
        "extractionCooldown": 2,
        "optViewportDimension": {
            "width": 600,
            "height": 800
        },
        "maxAdditionWaitingTimeForStateExtraction": 5,
        "extractDomStateData": true,
        "screenShotConfig": {
            "fullPage": false,
            "hideFixedElements": false,
            "useTranslateYScrollStrategy": false
        },
        "warmUpConfig": {
            "pageWarmUpScrollBy": 42,
            "pageWarmUpScrollDelay": 2,
            "pageWarmUpMaxScrolls": 5458
        }
    };

    let refWarmUp = {
        "stateId": "7dfaca76-9a99-4770-ad29-3731de31f241",
        "extractionDelay": 1,
        "extractionCooldown": 2,
        "optViewportDimension": {
            "width": 600,
            "height": 800
        },
        "maxAdditionWaitingTimeForStateExtraction": 5,
        "extractDomStateData": true,
        "screenShotConfig": {
            "fullPage": false,
            "hideFixedElements": false,
            "useTranslateYScrollStrategy": false
        }
    };

    let refEmptyObj = {};


    it('Serialize correctly with non null fields', function() {
        let config = new BrowserSessionStateExtractionConfig("7dfaca76-9a99-4770-ad29-3731de31f241", 1,2,
            new Dimension(600,800),5,true, new BrowserSessionScreenshotExtractionConfig(false, false),
            new BrowserSessionWarmUpConfig(42,2,5458));

        assert.equal(JSON.stringify(config), JSON.stringify(refNonNull));
    });

    it('Serialize correctly with null fields', function() {
        let config = new BrowserSessionStateExtractionConfig("7dfaca76-9a99-4770-ad29-3731de31f241", 1,2,
            new Dimension(600,800),5,true, new BrowserSessionScreenshotExtractionConfig(false, false),
            undefined);

        assert.equal(JSON.stringify(config), JSON.stringify(refWarmUp));
    });

    it('Serialize correctly with all null fields', function() {
        let config = new BrowserSessionStateExtractionConfig();

        assert.equal(JSON.stringify(config), JSON.stringify(refEmptyObj));
    });

    it('sends fact requests from the public package API with wrapped parameters', async function() {
        const requests: string[] = [];
        const stateId = "7dfaca76-9a99-4770-ad29-3731de31f241";
        const server = createServer((request, response) => {
            let body = "";
            request.setEncoding("utf8");
            request.on("data", chunk => { body += chunk; });
            request.on("end", () => {
                requests.push(body);
                response.writeHead(200, {"Content-Type": "application/json"});
                response.end(JSON.stringify(stateId));
            });
        });
        await new Promise<void>((resolve, reject) => {
            server.once("error", reject);
            server.listen(0, "127.0.0.1", resolve);
        });

        try {
            const port = (server.address() as AddressInfo).port;
            const environment = new WebmateEnvironment(`http://127.0.0.1:${port}/api/v1`);
            const session = new WebmateAPISession(new WebmateAuthInfo("token"), environment);
            const config = new BrowserSessionStateExtractionConfig();
            const artifact: FactType = {artifactType: "Page.ContentAnalysis"};
            const finding: FactType = {findingType: "LayoutComparison.IncorrectDimensions"};
            config.requestedFacts = [new FactRequest(artifact, {limit: 2}), new FactRequest(finding)];

            await session.browserSession.createState("checkpoint", stateId, config).toPromise();

            assert.lengthOf(requests, 1);
            assert.deepEqual(JSON.parse(requests[0]).extractionConfig.requestedFacts, [
                {factType: artifact, params: {value: {limit: 2}}},
                {factType: finding},
            ]);
        } finally {
            await new Promise<void>(resolve => server.close(() => resolve()));
        }
    });

});
