import {WebmateAPISession} from "../webmate-api-session";
import {WebmateAuthInfo} from "../webmate-auth-info";
import {WebmateEnvironment} from "../webmate-environment";
import {UriTemplate, WebmateAPIClient} from "../webmate-api-client";
import {DeviceId, ImageId, PackageId, ProjectId} from "../types";
import {Observable, of, throwError, timer} from "rxjs";
import {Map} from "immutable";
import {DeviceRequest} from "./device-request";
import {DeviceDTO} from "./device-dto";
import {ImageType} from "../packagemgmt/image-type";
import {map, mergeMap, retryWhen} from "rxjs/operators";
import {ImagePool} from "../packagemgmt/image-pool";
import {DevicePropertyNames} from "./device-properties";
import {Package} from "../packagemgmt/package";
import {uuidV4} from "../commonutils/uuid";

/**
 * Facade to webmate's Device subsystem.
 */
export class DeviceClient {

    private apiClient: DeviceApiClient = new DeviceApiClient(this.session.authInfo, this.session.environment);
    private readonly INSTALL_WAITING_POLLING_INTERVAL_MILLIS = 5000;
    private readonly MAX_INSTALL_WAITING_TIME_MILLIS = 10 * 60 * 1000;

    /**
     * Creates a DeviceClient based on a WebmateApiSession.
     *
     * @param session The WebmateApiSession the DeviceClient is supposed to be based on.
     */
    constructor(private session: WebmateAPISession) {}

    /**
     * Get Device info for Device Id.
     *
     * @param deviceId Id of Device for which info should be fetched.
     * @return device info.
     */
    public getDeviceInfo(deviceId: DeviceId): Observable<DeviceDTO> {
        return this.apiClient.getDeviceInfo(deviceId);
    }

    /**
     * Get all Device ids for a project.
     *
     * @param projectId Id of Project (as found in dashboard), for which devices should be retrieved.
     * @return Collection of device ids.
     */
    public getDeviceIdsForProject(projectId: ProjectId): Observable<Array<DeviceId>> {
        return this.apiClient.getDeviceIdsForProject(projectId);
    }

    /**
     * Request a device deployment by the specified device request.
     *
     * @param projectId Id of Project (as found in dashboard), for which devices should be retrieved.
     * @param deviceRequest Contains the defined device properties.
     * @param useDeployed If true, an already deployed device matching the requirements may be reused instead of
     *                     deploying a new one.
     */
    public requestDeviceByRequirements(projectId: ProjectId, deviceRequest: DeviceRequest, useDeployed?: boolean): Observable<DeviceDTO> {
        return this.apiClient.requestDeviceByRequirements(projectId, deviceRequest, useDeployed);
    }

    /**
     * Synchronize webmate with device. (Usually not necessary)
     *
     * @param deviceId DeviceId of device. Can be found in "Details" dialog of an item in webmate device overview.
     */
    public synchronizeDevice(deviceId: DeviceId): Observable<void> {
        return this.apiClient.synchronizeDevice(deviceId);
    }

    /**
     * Release device. The device will not be deployed afterwards.
     *
     * @param deviceId DeviceId of device. Can be found in "Details" dialog of an item in webmate device overview.
     */
    public releaseDevice(deviceId: DeviceId): Observable<void> {
        return this.apiClient.releaseDevice(deviceId);
    }

    /**
     * Reset device. If the device is a mobile device, the device cleanup workflow will be started. In case of a desktop device, the
     * machine will be rolled back to the latest snapshop, if one exists.
     *
     * @param deviceId DeviceId of device. Can be found in "Details" dialog of an item in webmate device overview.
     */
    public resetDevice(deviceId: DeviceId): Observable<void> {
        return this.apiClient.resetDevice(deviceId);
    }

    /**
     * Redeploy device. The device will be released and redeployed with the same properties as before.
     *
     * @param deviceId DeviceId of device. Can be found in "Details" dialog of an item in webmate device overview.
     */
    public redeployDevice(deviceId: DeviceId): Observable<void> {
        return this.apiClient.redeployDevice(deviceId);
    }

    /**
     * Write the app-install requirement for the given device. If instrumented is set to true, the instrumented version
     * will be used if available.
     * This method blocks until the device reports the package as installed or a timeout occurs.
     *
     * @param deviceId DeviceId of device. Can be found in "Details" dialog of an item in webmate device overview.
     * @param appId Id of app to be installed. Can be found in App management of the webmate device overview.
     * @param instrumented If true, the instrumented version of the app will be installed, if available.
     */
    installAppOnDevice(deviceId: DeviceId, appId: PackageId, instrumented: boolean = false): Observable<void> {
        return this.session.packages.getPackage(appId).pipe(mergeMap((appPackage: Package) => {
            // appId identifies the package document; the requirement has to name the concrete package to install.
            const resolvedPackageId = instrumented && appPackage.instrumentedPackageId ?
                appPackage.instrumentedPackageId : appPackage.origPackageId;
            const resolvedPackageType = instrumented && appPackage.instrumentedPackageType ?
                appPackage.instrumentedPackageType : appPackage.origPackageType;
            if (!resolvedPackageType) {
                throw new Error(`Could not determine package type for package ${resolvedPackageId}.`);
            }
            return this.apiClient.installAppOnDevice(deviceId, resolvedPackageId, resolvedPackageType).pipe(
                mergeMap((installationId: string) => this.waitForInstalledPackage(deviceId, resolvedPackageId, installationId))
            );
        }));
    }

    /**
     * Uploads am image to webmate. The image is defined by the given byte array and specified by the imageType. The
     * uploaded image can be referenced by the returned image id.
     *
     * @param projectId Id of Project (as found in dashboard), for which devices should be retrieved.
     * @param imageFilePath File path to image file.
     * @param imageName Desired name of the image.
     * @param imageType Image format type.
     * @return Id of the uploaded image.
     */
    uploadImage(projectId: ProjectId, imageFilePath: string, imageName: string, imageType: ImageType): Observable<ImageId> {
        return this.apiClient.uploadImage(projectId, imageFilePath, imageName, imageType);
    }

    /**
     * Uploads an image to a device. The image is identified by the given image id. The image must have been uploaded
     * to webmate before
     *
     * @param deviceId DeviceId of device. Can be found in "Details" dialog of an item in webmate device overview.
     * @param imageId Id of the image to be pushed to device.
     */
    uploadImageToDevice(deviceId: DeviceId, imageId: ImageId): Observable<void> {
        return this.apiClient.uploadImageToDevice(deviceId, imageId);
    }

    /**
     * Uploads an image to webmate and pushes it to a device. The image is defined by the given byte array and specified
     * by the imageType. The uploaded image can be referenced by the returned image id.
     *
     * @param projectId Id of Project (as found in dashboard), for which devices should be retrieved.
     * @param imageFilePath File path to image file.
     * @param imageName Desired name of the image.
     * @param imageType Image format type.
     * @param deviceId DeviceId of device. Can be found in "Details" dialog of an item in webmate device overview.
     * @return Id of the uploaded image.
     */
    uploadImageToDeviceWithFilePath(projectId: ProjectId, imageFilePath: string, imageName: string, imageType: ImageType,
                                    deviceId: DeviceId): Observable<ImageId> {
        return this.apiClient.uploadImageToDeviceWithFilePath(projectId, imageFilePath, imageName, imageType, deviceId);
    }

    /**
     * Configure the camera simulation to use the given selectedImageId. The simulation can be enabled or disabled.
     * The SDK writes the required device properties sequentially.
     *
     * @param deviceId DeviceId of device. Can be found in "Details" dialog of an item in webmate device overview.
     * @param selectedImageId Image id of an already uploaded image. The parameter sets the image that is to be used for
     *                        the camera simulation. It can also be null to reset the selected image.
     * @param simulate Disables or enables the camera simulation.
     */
    setCameraSimulation(deviceId: DeviceId, selectedImageId: ImageId, simulate: boolean): Observable<void> {
        return this.apiClient.setCameraSimulation(deviceId, selectedImageId, simulate, new ImagePool(selectedImageId));
    }

    /**
     * Configure the biometrics simulation on a device.
     * The SDK writes the required device properties sequentially.
     *
     * @param deviceId             The device id of the device.
     * @param simulateBiometrics   True if the biometrics simulation should be enabled, false otherwise.
     * @param acceptAuthentication True if the device should immediately accept the simulated authentication,
     *                             false if the device should immediately reject the simulated authentication.
     *                             Note that this flag only has any effect if <code>simulateBiometrics</code> is true.
     */
    setBiometricsSimulation(deviceId: DeviceId, simulateBiometrics: boolean, acceptAuthentication: boolean): Observable<void> {
        return this.apiClient.setBiometricsSimulation(deviceId, simulateBiometrics, acceptAuthentication);
    }

    /**
     * Uploads an image to webmate, pushes it to a device and configures the camera simulation to use the image. The
     * image is defined by the given byte array and specified by the imageType. The uploaded image can be referenced by
     * the returned image id. The camera simulation will be enabled.
     *
     * @param projectId Id of Project (as found in dashboard), for which devices should be retrieved.
     * @param imageFilePath File path to image file.
     * @param imageName Desired name of the image.
     * @param imageType Image format type.
     * @param deviceId DeviceId of device. Can be found in "Details" dialog of an item in webmate device overview.
     * @return Id of the uploaded image.
     */
    public uploadImageToDeviceAndSetForCameraSimulationWithFilePath(projectId: ProjectId, imageFilePath: string,
                                                                    imageName: string, imageType: ImageType,
                                                                    deviceId: DeviceId): Observable<ImageId> {

        return this.apiClient.uploadImageToDeviceWithFilePath(projectId, imageFilePath, imageName, imageType, deviceId).pipe(
            mergeMap((imageId: string) => {
                return this.apiClient.setCameraSimulation(deviceId, imageId, true, new ImagePool(imageId)).pipe(map(_ => imageId));
            })
        );
    }

    /**
     * Wait until the device reports the installation with the given id as finished. Matching on the installation id
     * (rather than the package id) ensures that a previous installation of the same package is not mistaken for the
     * one that has just been requested. Fails if the device reports the installation as failed or on timeout.
     */
    private waitForInstalledPackage(deviceId: DeviceId, packageId: PackageId, installationId: string, maxWaitingTimeMillis?: number): Observable<void> {
        if (!maxWaitingTimeMillis) maxWaitingTimeMillis = this.MAX_INSTALL_WAITING_TIME_MILLIS;
        const maxRetries: number = maxWaitingTimeMillis / this.INSTALL_WAITING_POLLING_INTERVAL_MILLIS;
        const notInstalledYet = new Error(`Package ${packageId} is not reported as installed yet.`);
        return of("").pipe(
            mergeMap(() => this.apiClient.getDeviceInfo(deviceId)),
            map((deviceInfo: DeviceDTO) => {
                const state = this.getInstallationState(deviceInfo, installationId);
                if (state === "failed") {
                    throw new Error(`Installation of package ${packageId} on device ${deviceId} failed.`);
                }
                if (state !== "finished") {
                    throw notInstalledYet;
                }
            }),
            retryWhen((errors: Observable<any>) => errors.pipe(
                mergeMap((error: any, retry: number) => {
                    if (error !== notInstalledYet) {
                        return throwError(error);
                    }
                    if (retry >= maxRetries) {
                        return throwError(new Error(`Package ${packageId} was not installed on device ${deviceId} within ${maxWaitingTimeMillis} ms.`));
                    }
                    return timer(this.INSTALL_WAITING_POLLING_INTERVAL_MILLIS);
                })
            ))
        );
    }

    private getInstallationState(deviceInfo: DeviceDTO, installationId: string): string | undefined {
        const installedPackagesProperty = deviceInfo.properties && deviceInfo.properties[DevicePropertyNames.InstalledPackages];
        const installedPackages = this.normalizeInstalledPackages(installedPackagesProperty);
        const installation = installedPackages.find((installedPackage: any) => {
            return installedPackage && installedPackage.installationId === installationId;
        });
        return installation ? installation.state : undefined;
    }

    private normalizeInstalledPackages(installedPackagesProperty: any): any[] {
        if (!installedPackagesProperty) {
            return [];
        }
        if (Array.isArray(installedPackagesProperty)) {
            return installedPackagesProperty;
        }
        if (Array.isArray(installedPackagesProperty.installedPackages)) {
            return installedPackagesProperty.installedPackages;
        }
        return [installedPackagesProperty];
    }

}

export class DeviceApiClient extends WebmateAPIClient {

    private getDeviceInfoRoute = new UriTemplate("/device/devices/${deviceId}");
    private getDeviceIdsForProjectRoute = new UriTemplate("/projects/${projectId}/device/devices");
    private requestDeviceByRequirementsForProjectRoute = new UriTemplate("/projects/${projectId}/device/devices");
    private synchronizeDeviceRoute = new UriTemplate("/device/devices/${deviceId}/sync");
    private releaseDeviceRoute = new UriTemplate("/device/devices/${deviceId}");
    private resetDeviceRoute = new UriTemplate("/device/devices/${deviceId}/reset");
    private redeployDeviceRoute = new UriTemplate("/device/devices/${deviceId}/redeploy");

    private setDevicePropertyRequirementRoute = new UriTemplate("/device/devices/${deviceId}/requirements/propertyRequirement");
    private uploadImageRoute = new UriTemplate("/projects/${projectId}/images");
    private uploadImageToDeviceRoute = new UriTemplate("/device/${deviceId}/image/${imageId}");

    constructor(authInfo: WebmateAuthInfo, environment: WebmateEnvironment) {
        super(authInfo, environment);
    }

    public getDeviceInfo(deviceId: DeviceId): Observable<DeviceDTO> {
        return this.sendGET(this.getDeviceInfoRoute, Map({"deviceId": deviceId}));
    }

    public getDeviceIdsForProject(projectId: ProjectId): Observable<Array<DeviceId>> {
        return this.sendGET(this.getDeviceIdsForProjectRoute, Map({"projectId": projectId}));
    }

    public requestDeviceByRequirements(projectId: ProjectId, deviceRequest: DeviceRequest, useDeployed?: boolean): Observable<DeviceDTO> {
        let queryParams = useDeployed == null ? undefined : Map({"useDeployed": String(useDeployed)});
        return this.sendPOST(this.requestDeviceByRequirementsForProjectRoute, Map({"projectId": projectId}), deviceRequest.asJson(), queryParams);
    }

    public synchronizeDevice(deviceId: DeviceId): Observable<void> {
        return this.sendPOST(this.synchronizeDeviceRoute, Map({"deviceId": deviceId}));
    }

    public releaseDevice(deviceId: DeviceId): Observable<void> {
        return this.sendDELETE(this.releaseDeviceRoute, Map({"deviceId": deviceId}));
    }

    public resetDevice(deviceId: DeviceId): Observable<void> {
        return this.sendPOST(this.resetDeviceRoute, Map({"deviceId": deviceId}));
    }

    public redeployDevice(deviceId: DeviceId): Observable<void> {
        return this.sendPOST(this.redeployDeviceRoute, Map({"deviceId": deviceId}));
    }

    /**
     * Writes the requirement to install the given package on the device and returns the id of the requested installation.
     */
    installAppOnDevice(deviceId: DeviceId, appId: PackageId, packageType: string): Observable<string> {
        let params = Map({
            "deviceId": deviceId
        });
        const installationId: string = uuidV4();
        const body = {
            [DevicePropertyNames.InstalledPackages]: {
                "installationId": installationId,
                "packageId": appId,
                "packageType": packageType,
                "state": "finished"
            }
        };

        return this.sendPOST(this.setDevicePropertyRequirementRoute, params, body).pipe(map(() => installationId));
    }

    uploadImage(projectId: ProjectId, imageFilePath: string, imageName: string, imageType: ImageType): Observable<ImageId> {
        let contentType = "image/" + imageType;
        let params = Map({
            "projectId": projectId
        });
        let queryParams = Map({
            "name": imageName
        });

        return this.sendPOSTWithFile(this.uploadImageRoute, imageFilePath, params, contentType, queryParams);
    }

    uploadImageToDevice(deviceId: DeviceId, imageId: ImageId): Observable<void> {
        let params = Map({
            "deviceId": deviceId,
            "imageId": imageId
        });
        return this.sendPOST(this.uploadImageToDeviceRoute, params);
    }

    uploadImageToDeviceWithFilePath(projectId: ProjectId, imageFilePath: string, imageName: string, imageType: ImageType,
                                    deviceId: DeviceId): Observable<ImageId> {
        return this.uploadImage(projectId, imageFilePath, imageName, imageType).pipe(
            mergeMap((imageId: string) => {
                return this.uploadImageToDevice(deviceId, imageId).pipe(map(_ => {
                    return imageId;
                }));
            })
        );
    }

    setCameraSimulation(deviceId: DeviceId, imageId: ImageId, simulate: boolean, imagePool: ImagePool): Observable<void> {
        if (!imagePool.contains(imageId)) {
            throw new Error(`The given image pool must contain the passed image id.`);
        }
        let params = Map({
            "deviceId": deviceId
        });
        let selectedImageId = !imageId ? null : imageId;
        const mediaSettingsBody = {
            [DevicePropertyNames.MediaSettings]: imagePool.asJson()
        };
        const cameraSimulationBody = {
            [DevicePropertyNames.SimulateCamera]: {
                "enabled": simulate,
                "selectedImage": selectedImageId
            }
        };

        return this.sendPOST(this.setDevicePropertyRequirementRoute, params, mediaSettingsBody).pipe(mergeMap(() => {
            return this.sendPOST(this.setDevicePropertyRequirementRoute, params, cameraSimulationBody);
        }));
    }

    setBiometricsSimulation(deviceId: DeviceId, simulate: boolean, accept: boolean): Observable<void> {
        const params = Map({"deviceId": deviceId});
        const simulateBiometricsBody = {
            [DevicePropertyNames.SimulateBiometrics]: simulate
        };
        const acceptBiometricsBody = {
            [DevicePropertyNames.BiometricAuthentication]: accept
        };
        return this.sendPOST(this.setDevicePropertyRequirementRoute, params, simulateBiometricsBody).pipe(mergeMap(() => {
            return this.sendPOST(this.setDevicePropertyRequirementRoute, params, acceptBiometricsBody);
        }));
    }

}
