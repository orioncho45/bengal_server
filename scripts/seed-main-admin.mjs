import "dotenv/config";
import bcrypt from "bcrypt";
import prisma from "../src/core/database/prisma.js";
import {
    normalizeEmail,
    optionalName,
    requiredName,
    validatePassword
} from "../src/modules/admin/users/utils/userValidation.js";

function readSeedInput() {
    const email = normalizeEmail(process.env.ADMIN_SEED_EMAIL);
    const password = validatePassword(process.env.ADMIN_SEED_PASSWORD);
    const firstName = requiredName(
        process.env.ADMIN_SEED_FIRST_NAME || "Prime",
        "First name"
    );
    const lastName = optionalName(
        process.env.ADMIN_SEED_LAST_NAME || "Admin",
        "Last name"
    );

    return { email, password, firstName, lastName };
}

async function seedMainAdmin() {
    const data = readSeedInput();
    const existing = await prisma.user.findUnique({
        where: { email: data.email }
    });

    if (existing) {
        await prisma.user.update({
            where: { id: existing.id },
            data: {
                firstName: data.firstName,
                lastName: data.lastName,
                status: "ACTIVE",
                isMainAdmin: true,
                permissions: []
            }
        });

        console.log(
            `Main admin already existed. Activated and promoted: ${data.email}`
        );
        console.log(
            "Password was not changed. To reset it, use forgot password or change it from the admin panel."
        );
        return;
    }

    await prisma.user.create({
        data: {
            firstName: data.firstName,
            lastName: data.lastName,
            email: data.email,
            password: await bcrypt.hash(data.password, 12),
            status: "ACTIVE",
            isMainAdmin: true,
            permissions: []
        }
    });

    console.log(`Main admin created: ${data.email}`);
}

seedMainAdmin()
    .catch(error => {
        console.error(error?.message || error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
