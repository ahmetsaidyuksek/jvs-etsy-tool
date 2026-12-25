import {buildInbox,type InboxData,type InboxTask} from "./model";

// Without a selected shop only workspace setup can be acted on. Never
// report a missing Etsy token simply because the dashboard is in overview.
export function dashboardTasks(data:InboxData|null, options:{
  legacy:boolean;driveConnected:boolean;root:boolean;hasShops:boolean;
}):InboxTask[]{
  const snapshot=data??{
    listings:{readinessErrors:0,neverSent:0,dirty:0,pushErrors:0},
    mockups:{skusWithoutListings:[],skusWithoutMockups:0,profilesMissingColors:[]},
    health:{syncPending:0,syncKindsWithIssues:0,syncErrorKinds:0},
    connections:{etsyConnected:options.hasShops,etsyTokenAgeDays:null,driveConnected:options.driveConnected,driveRootFolder:options.root,cronSecretOk:true},
  };
  return buildInbox(snapshot).flatMap(group=>group.tasks)
    .filter(task=>options.legacy||task.href!=="/settings#sync")
    .map(task=>!data&&task.taskKey==="etsyDisconnected"?{...task,href:"/shops?view=manage"}:task);
}
