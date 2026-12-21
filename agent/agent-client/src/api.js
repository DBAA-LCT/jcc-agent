/** 
auth: DBAA-LCT
date: 2026-12-21
desc: agent-server 聊天服务
*/



// async 和 await用来处理需要等待的操作，比如网络请求
async function sendQuestion(question){
    const response = await fetch("http://127.0.0.1:7832/api/chat", {
        method:"POST",
        headers:{
            "Content-Type": "application/json",
        },
        // JSON.stringify({question}) 把问题转换成JSON请求体，这里的 {question} 是 {"question": question}的简写
        body: JSON.stringify({question }),
    });

    // response.ok 用来判断 HTTP 状态是否表示成功；失败时抛出错误，交给调用方处理。
    if (!response.ok){
        throw new Error(`后端请求失败，状态码：${response.status}`);
    }

    return await response.json();
}

// module.exports 把函数提供给其他文件使用。当前项目配置的是 CommonJS，所以使用这种导出方式。
module.exports = {
    sendQuestion,
}
