/** 
auth: DBAA-LCT
date: 2026-12-21
desc: agent-server 客户端入口
*/

const readline = require("node:readline/promises");
const { stdin, stdout } = require("node:process");
const { sendQuestion } = require("./api");

async function main(){
    const rl = readline.createInterface({
        input: stdin,
        output: stdout,
    })

    try {
        const question = await rl.question("请输入你的问题:")
        const result = await sendQuestion(question)

        console.log("Agent: ", result.message)
    } catch (error){
        console.error("请求失败:", error.message)
    } finally {
        rl.close()
    }
}

main();