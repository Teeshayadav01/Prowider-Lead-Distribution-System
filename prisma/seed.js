const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const db = new PrismaClient();
async function main() {
  for (let id = 1; id <= 3; id++) {
    await db.service.upsert({where:{id},update:{},create:{id,name:'Service '+id}});
    await db.rotation.upsert({where:{serviceId:id},update:{},create:{serviceId:id}});
  }
  for (let id = 1; id <= 8; id++) {
    await db.provider.upsert({where:{id},update:{},create:{id,name:'Provider '+id,email:'provider'+id+'@example.com'}});
    for (const serviceId of [id <= 4 ? 1 : 2, 3]) {
      await db.providerService.upsert({where:{providerId_serviceId:{providerId:id,serviceId}},update:{},create:{providerId:id,serviceId}});
    }
  }
  if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 12) throw Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters)');
  const email = process.env.ADMIN_EMAIL.toLowerCase();
  await db.user.upsert({where:{email},update:{},create:{email,passwordHash:await bcrypt.hash(process.env.ADMIN_PASSWORD,12),role:'ADMIN'}});
}
main().finally(()=>db.$disconnect()).catch(e=>{console.error(e.message);process.exitCode=1});
