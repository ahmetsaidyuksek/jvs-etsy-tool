import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createScratchDb } from "../../test-support/scratch-db";
import type { EtsyShopListing } from "./types";

test("scoped read APIs isolate shops, validate response ownership, and discard buyer details",async()=>{
  const scratch=await createScratchDb();
  process.env.DATABASE_URL=scratch.url;process.env.SESSION_SECRET="scoped-shop-test-fixture".repeat(3);process.env.AUTH_EMAIL_OTP_REQUIRED="1";
  process.env.ETSY_API_KEY="fixture-key";process.env.ETSY_SHARED_SECRET="fixture-secret";
  const {prisma}=await import("@/lib/db");
  const {issueSession,verifyDatabaseSession}=await import("@/lib/auth/store");
  const {storeVerifiedShop,listWorkspaceShops,archiveWorkspaceShop}=await import("./shop-registry");
  const {getShopReadApi,ownerDashboardShops,activeViewShops,fetchListings,fetchReceipts,mapShopView,listingSummary,receiptSummary,money}=await import("./scoped-shop");
  const originalFetch=globalThis.fetch;
  try{
    async function session(id:string){
      await prisma.authAccount.create({data:{id,email:id+"@example.test",passwordHash:"fixture",emailVerifiedAt:new Date()}});
      await prisma.authWorkspace.create({data:{id,name:"Fixture"+id}});
      await prisma.authMembership.create({data:{accountId:id,workspaceId:id}});
      return (await verifyDatabaseSession(await issueSession({id,workspaceId:id,sessionVersion:1},"password")))!;
    }
    const a=await session("workspace-a"),b=await session("workspace-b");
    const identity=(id:string)=>({etsyShopId:id,etsyUserId:"77",name:"Shop "+id,tokens:{accessToken:"access-"+id,refreshToken:"refresh-"+id,expiresAt:new Date(Date.now()+3600000)},scopes:"listings_r transactions_r"});
    const sa=await storeVerifiedShop(a,identity("101")),sa2=await storeVerifiedShop(a,identity("102")),sb=await storeVerifiedShop(b,identity("201"));
    const seen:string[]=[];
    globalThis.fetch=async(input,init)=>{
      const url=new URL(String(input));assert.equal(url.hostname,"api.etsy.com");assert.equal(init?.method,"GET");
      const match=url.pathname.match(/\/shops\/(101|102|201)\/(listings|receipts)$/);assert.ok(match);
      const id=match[1];assert.equal(new Headers(init?.headers).get("authorization"),"Bearer access-"+id);seen.push(id+":"+match[2]);
      if(match[2]==="listings")return new Response(JSON.stringify({count:1,results:[{listing_id:Number(id)*100,shop_id:Number(id),title:"Listing "+id,state:"active",quantity:3,price:{amount:1234,divisor:100,currency_code:"USD"}}]}));
      return new Response(JSON.stringify({count:1,results:[{receipt_id:Number(id)*200,shop_id:Number(id),is_paid:true,created_timestamp:1735000000,status:"paid",grandtotal:{amount:8765,divisor:100,currency_code:"EUR"},refunds:[],buyer_email:"private@example.test",first_line:"private home",transactions:[{title:"Product "+id,quantity:2}]}]}));
    };
    const shops=await listWorkspaceShops(a);
    assert.deepEqual(activeViewShops(shops,sa2.id).map(s=>s.id),[sa2.id]);
    assert.deepEqual((await ownerDashboardShops(a)).map(s=>s.id).sort(),[sa.id,sa2.id].sort());
    const results=await mapShopView(a,activeViewShops(shops,"all"),(api,shop)=>fetchListings(api,shop,"active",1));
    assert.equal(results.length,2);assert.deepEqual(results.map(r=>r.data?.rows[0].title).sort(),["Listing 101","Listing 102"]);
    const api=await getShopReadApi(a,sa2.id);
    const receipt=await fetchReceipts(api,sa2,30,1);
    assert.equal(receipt.rows[0].total?.currency,"EUR");
    assert.ok(!JSON.stringify(receipt).includes("private"));
    await assert.rejects(getShopReadApi(a,sb.id));await assert.rejects(getShopReadApi(b,sa.id));
    assert.throws(()=>listingSummary({listing_id:55,shop_id:102,title:"wrong"} as EtsyShopListing,sa));
    assert.throws(()=>receiptSummary({receipt_id:55,shop_id:102} as never,sa));
    assert.equal(money({amount:15,divisor:10,currency_code:"GBP"})?.amount,1.5);
    assert.equal(money({amount:1,divisor:0,currency_code:"USD"}),null);
    await archiveWorkspaceShop(a,sa2.id);
    assert.deepEqual((await ownerDashboardShops(a)).map(s=>s.id),[sa.id]);
    await assert.rejects(getShopReadApi(a,sa2.id));await assert.rejects(api.getShopListings({state:"active"}));
    assert.deepEqual(seen.sort(),["101:listings","102:listings","102:receipts"]);
  }finally{globalThis.fetch=originalFetch;await prisma.$disconnect();scratch.cleanup();}
});
